import { QuizPlay } from "@/components/lab/quiz-play"

export const dynamic = "force-dynamic"

export default function QuizPage() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-6 sm:py-10">
      <QuizPlay />
    </main>
  )
}
