// Split only explicit question boundaries. Conjunctions within one question
// stay with the existing cross-domain and task planners.
export function independentQuestions(value: string) {
  const text = value.trim()
  const masked = text.replace(/«[^»]*»|"[^"]*"|“[^”]*”/gu, (quote) => ' '.repeat(quote.length))
  const boundaries = masked.matchAll(
    /(?<=\?)\s*(?=[\p{L}\d])|\r?\n+(?=\s*(?:\d+[.)]\s+)?(?:как|где|когда|какие|что|сколько|how|where|when|which|what)(?![\p{L}]))|,\s*(?=(?:где|когда|какие|сколько|объясни|составь|where|when|which|explain)(?![\p{L}]))|\s+(?:и|and)\s+(?=(?:объясни|составь|когда|где|во сколько|explain|make a plan|when|where)(?![\p{L}]))/giu,
  )
  let start = 0
  const items = []
  for (const boundary of boundaries) {
    items.push(text.slice(start, boundary.index).trim())
    start = boundary.index + boundary[0].length
  }
  items.push(text.slice(start).trim())
  const questions = items.map((item) => item.replace(/^\d+[.)]\s+/u, '')).filter(Boolean)
  return questions.length > 1 ? questions : undefined
}
