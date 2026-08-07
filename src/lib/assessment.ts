export function isFieldworkAssessment(test?: { test_type?: string | null; assessment_type?: string | null }) {
  return test?.test_type === "fieldwork" || test?.assessment_type === "fieldwork";
}
