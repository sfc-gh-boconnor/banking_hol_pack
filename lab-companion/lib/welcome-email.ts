// The welcome email an attendee gets with their sign-in, sent from the facilitator's own mailbox (a
// mailto: link, or the mail-merge template with the attendee CSV). Nothing here sends anything.

export type WelcomeDetails = { firstName?: string; username: string; password: string; snowsight: string; app: string }

export const WELCOME_SUBJECT = "Your sign-in for the Snowflake banking lab"

/** Plain text, so it reads the same in every mail client. Placeholders in {{double braces}} for mail merge. */
export function welcomeBody(d: WelcomeDetails): string {
  return [
    `Hi ${d.firstName || "there"},`,
    "",
    "Here is your sign-in for the Snowflake banking lab.",
    "",
    `User name: ${d.username}`,
    `One-time password: ${d.password}`,
    "",
    "1. On the laptop you'll use for the lab (not your phone), open:",
    `   ${d.app || d.snowsight}`,
    "2. Sign in with the details above and choose a new password.",
    "3. When asked to set up MFA, choose Authenticator app and scan the code with your phone.",
    "   Avoid saving a passkey on your phone: it's awkward to use from the laptop.",
    "",
    `Snowsight, where you'll do some of the steps: ${d.snowsight}`,
    "",
    "Please keep this email private. The password works once.",
  ].join("\n")
}

/** A mailto: link that opens the email ready to send. */
export function welcomeMailto(to: string, d: WelcomeDetails): string {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(WELCOME_SUBJECT)}&body=${encodeURIComponent(welcomeBody(d))}`
}

/** The same email with mail-merge fields named after the attendee CSV's columns. */
export const MERGE_TEMPLATE = `Subject: ${WELCOME_SUBJECT}\n\n` + welcomeBody({
  firstName: "{{first_name}}", username: "{{username}}", password: "{{one_time_password}}",
  snowsight: "{{sign_in}}", app: "{{lab_companion}}",
})
