"""Tests for setup/tools/service_key.py: python3 -m unittest setup/tools/test_service_key.py"""
import importlib.util, subprocess, tempfile, unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location("service_key", Path(__file__).with_name("service_key.py"))
sk = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sk)


class ServiceKeyTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        sk.ROOT = self.tmp  # keys go to a scratch folder, never the real repo
        subprocess.run(["git", "init", "-q", str(self.tmp)], check=True)
        (self.tmp / ".gitignore").write_text(".keys/\n")

    def test_keygen_writes_a_private_pem_and_a_public_key(self):
        sk.keygen("test-event", force=False)
        pem, pub = sk.paths("test-event")
        self.assertTrue(pem.read_text().startswith("-----BEGIN"))
        self.assertEqual(oct(pem.stat().st_mode & 0o777), "0o600")
        self.assertTrue(pub.read_text().startswith("-----BEGIN PUBLIC KEY-----"))
        self.assertEqual(pub, self.tmp / "dataops-integration" / "service_keys" / "test-event.pub")
        self.assertIn(".keys", str(pem))

    def test_keygen_refuses_to_overwrite(self):
        sk.keygen("local", force=False)
        with self.assertRaises(SystemExit):
            sk.keygen("local", force=False)

    def test_sql_has_the_public_key_and_no_private_key(self):
        sk.keygen("local", force=False)
        pem, pub = sk.paths("local")
        out = sk.sql(pub)
        self.assertIn("CREATE OR REPLACE USER HOL_COCO_ADMIN", out)
        self.assertIn("GRANT ROLE ACCOUNTADMIN TO USER HOL_COCO_ADMIN", out)
        self.assertNotIn("PRIVATE", out)
        private_body = "".join(l for l in pem.read_text().splitlines() if not l.startswith("-----"))
        self.assertNotIn(private_body[:40], out)

    def test_sql_refuses_a_private_key_and_anything_not_a_key(self):
        sk.keygen("local", force=False)
        pem, _ = sk.paths("local")
        with self.assertRaises(SystemExit):
            sk.sql(pem)
        bad = self.tmp / "bad.pub"
        bad.write_text("-----BEGIN PUBLIC KEY-----\nAAAA'; DROP USER X; --\n-----END PUBLIC KEY-----\n")
        with self.assertRaises(SystemExit):
            sk.sql(bad)
        bad.write_text("not a key at all")
        with self.assertRaises(SystemExit):
            sk.sql(bad)

    def test_install_accepts_the_matching_key_and_refuses_another(self):
        sk.keygen("test-event", force=False)
        pem, _ = sk.paths("test-event")
        given = self.tmp / "Downloads-key.pem"
        given.write_bytes(pem.read_bytes())
        pem.unlink()
        with self.assertRaises(SystemExit):
            sk.install("test-event", None)  # missing until installed
        sk.install("test-event", given)
        self.assertEqual(pem.read_bytes(), given.read_bytes())
        self.assertEqual(oct(pem.stat().st_mode & 0o777), "0o600")
        sk.keygen("local", force=False)
        other, _ = sk.paths("local")
        with self.assertRaises(SystemExit):
            sk.install("test-event", other)  # a different event's key doesn't match

    def test_rejects_odd_targets_and_accounts(self):
        with self.assertRaises(SystemExit):
            sk.paths("../escape")
        with self.assertRaises(SystemExit):
            sk.connect("acct; rm -rf /", "local")


if __name__ == "__main__":
    unittest.main()
