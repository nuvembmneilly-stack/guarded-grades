export interface ExamPhotoScheduleParams {
  answeredCount: number;
  questionIndex: number;
  photoCount: number;
  isSubmitting?: boolean;
  maxPhotos?: number;
}

export function shouldCaptureExamPhoto({
  answeredCount,
  questionIndex,
  photoCount,
  isSubmitting = false,
  maxPhotos = 999,
}: ExamPhotoScheduleParams) {
  if (photoCount >= maxPhotos) return false;
  if (isSubmitting) return true;

  const triggers = new Set([0, 4, 9]);
  const firstAnswerTrigger = answeredCount === 1 && questionIndex === 0;
  const questionTrigger = triggers.has(questionIndex);
  return firstAnswerTrigger || questionTrigger;
}
