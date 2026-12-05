import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import {
  feedbackCategories,
  submitFeedback,
  type FeedbackCategory,
} from '@/entities/feedback'
import { Button } from '@/shared/ui/button'
import { Textarea } from '@/shared/ui/fields'

export function ProductFeedbackForm() {
  const [expanded, setExpanded] = useState(false)
  const [category, setCategory] = useState<FeedbackCategory>('rating')
  const [rating, setRating] = useState<number | null>(null)
  const [comment, setComment] = useState('')
  const [request, setRequest] = useState<string>()
  const [sent, setSent] = useState(false)
  const submit = useMutation({
    mutationFn: (id: string) =>
      submitFeedback({
        request: id,
        category,
        rating,
        comment: comment.trim(),
      }),
    onSuccess() {
      setSent(true)
      setExpanded(false)
      setRating(null)
      setComment('')
      setRequest(undefined)
    },
  })
  const valid =
    category === 'rating' ? rating !== null : Boolean(comment.trim() || rating)

  if (!expanded)
    return (
      <div className="space-y-2 border-b border-border pb-3">
        {sent && <p role="status">Спасибо, отзыв отправлен.</p>}
        <Button
          variant="secondary"
          onClick={() => {
            setExpanded(true)
            setSent(false)
          }}
        >
          Оставить отзыв в приложении
        </Button>
      </div>
    )
  return (
    <form
      className="space-y-3 border-b border-border pb-3"
      aria-label="Отзыв"
      onSubmit={(event) => {
        event.preventDefault()
        if (!valid || submit.isPending) return
        const id = request ?? crypto.randomUUID()
        setRequest(id)
        submit.mutate(id)
      }}
    >
      <fieldset disabled={submit.isPending} className="space-y-2">
        <legend className="font-semibold">Тема отзыва</legend>
        <div className="flex flex-wrap gap-2">
          {(Object.keys(feedbackCategories) as FeedbackCategory[]).map(
            (value) => (
              <Button
                key={value}
                variant={value === category ? 'secondary' : 'outline'}
                aria-pressed={value === category}
                onClick={() => {
                  setCategory(value)
                  setRequest(undefined)
                }}
              >
                {feedbackCategories[value]}
              </Button>
            ),
          )}
        </div>
      </fieldset>
      <fieldset disabled={submit.isPending} className="space-y-2">
        <legend className="font-semibold">Оценка от 1 до 5</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((score) => (
            <Button
              key={score}
              variant={score === rating ? 'secondary' : 'outline'}
              aria-pressed={score === rating}
              onClick={() => {
                setRating(score === rating ? null : score)
                setRequest(undefined)
              }}
            >
              {score}
            </Button>
          ))}
        </div>
      </fieldset>
      <label className="grid gap-1">
        Комментарий
        <Textarea
          maxLength={1000}
          rows={3}
          value={comment}
          disabled={submit.isPending}
          onChange={(event) => {
            setComment(event.target.value)
            setRequest(undefined)
          }}
        />
      </label>
      <p className="text-sm text-muted-foreground">
        Не указывай пароли, коды и личные данные. Текст чата не прикрепляется
        автоматически.
      </p>
      {submit.isError && (
        <p role="alert" className="text-destructive">
          {submit.error.message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!valid} loading={submit.isPending}>
          Отправить отзыв
        </Button>
        <Button
          variant="ghost"
          disabled={submit.isPending}
          onClick={() => {
            setExpanded(false)
            submit.reset()
          }}
        >
          Закрыть форму
        </Button>
      </div>
    </form>
  )
}
