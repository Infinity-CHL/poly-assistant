/** Transport-neutral input for a future task command authenticated as the student. */
export interface CreateStudentTask {
  title: string
  description?: string
  deadline?: string
  priority?: 'low' | 'normal' | 'high'
}

export interface CreatedStudentTask {
  id: string
}
