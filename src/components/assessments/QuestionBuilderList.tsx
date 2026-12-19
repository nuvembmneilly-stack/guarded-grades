import { useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Plus, Trash2, CheckCircle2, AlignLeft, ListChecks, BookOpen, BookmarkPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { useQueryClient } from "@tanstack/react-query";
import { QuestionBankDialog } from "./QuestionBankDialog";

export type QuestionTypeOption = "multiple_choice" | "short_answer";

export interface DraftOption {
  text: string;
  isCorrect: boolean;
}

export interface DraftQuestion {
  title: string;
  points: number;
  questionType: QuestionTypeOption;
  options: DraftOption[];
}

export function createEmptyDraftQuestion(defaultPoints = 1): DraftQuestion {
  return {
    title: "",
    points: defaultPoints,
    questionType: "multiple_choice",
    options: [
      { text: "", isCorrect: true },
      { text: "", isCorrect: false },
      { text: "", isCorrect: false },
      { text: "", isCorrect: false },
    ],
  };
}

interface QuestionBuilderListProps {
  questions: DraftQuestion[];
  onChange: (next: DraftQuestion[]) => void;
  defaultPoints?: number;
  subjectId?: string;
}

export function QuestionBuilderList({
  questions,
  onChange,
  defaultPoints = 1,
  subjectId,
}: QuestionBuilderListProps) {
  const { user } = useAuth();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [bankOpen, setBankOpen] = useState(false);
  const [savingIndex, setSavingIndex] = useState<number | null>(null);

  const handleSaveToBank = async (q: DraftQuestion, qIndex: number) => {
    if (!q.title.trim()) {
      toast({ title: "Enunciado vazio", description: "Preenche o enunciado antes de guardar no banco.", variant: "destructive" });
      return;
    }
    setSavingIndex(qIndex);
    try {
      const { error } = await (supabase as any).from("question_bank").insert({
        owner_id: user?.id || null,
        subject_id: subjectId || null,
        title: q.title.trim(),
        question_type: q.questionType,
        points: q.points || defaultPoints,
        options: q.questionType === "short_answer" ? [] : q.options.filter((o) => o.text.trim() !== ""),
      });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["question-bank"] });
      toast({ title: "Questão guardada no banco!", description: "Podes reutilizá-la noutros testes e exames." });
    } catch (err: any) {
      toast({ title: "Erro ao guardar no banco", description: err?.message || "Tenta novamente.", variant: "destructive" });
    } finally {
      setSavingIndex(null);
    }
  };

  const handleImportFromBank = (imported: DraftQuestion[]) => {
    const hasOnlyBlank = questions.length === 1 && !questions[0].title.trim();
    onChange(hasOnlyBlank ? imported : [...questions, ...imported]);
  };
  const addQuestion = () => {
    onChange([...questions, createEmptyDraftQuestion(defaultPoints)]);
  };

  const removeQuestion = (index: number) => {
    onChange(questions.filter((_, i) => i !== index));
  };

  const updateQuestion = <K extends keyof DraftQuestion>(
    index: number,
    field: K,
    value: DraftQuestion[K]
  ) => {
    const updated = questions.map((q, i) => (i === index ? { ...q, [field]: value } : q));
    onChange(updated);
  };

  const updateOption = (qIndex: number, oIndex: number, text: string) => {
    const updated = questions.map((q, i) => {
      if (i !== qIndex) return q;
      return {
        ...q,
        options: q.options.map((o, j) => (j === oIndex ? { ...o, text } : o)),
      };
    });
    onChange(updated);
  };

  const setCorrectOption = (qIndex: number, oIndex: number) => {
    const updated = questions.map((q, i) => {
      if (i !== qIndex) return q;
      return {
        ...q,
        options: q.options.map((o, j) => ({ ...o, isCorrect: j === oIndex })),
      };
    });
    onChange(updated);
  };

  return (
    <div className="border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <Label className="text-base font-semibold">Perguntas ({questions.length})</Label>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setBankOpen(true)} className="gap-1.5">
            <BookOpen className="h-3.5 w-3.5" /> Importar do Banco
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={addQuestion} className="gap-1">
            <Plus className="h-3 w-3" /> Adicionar Pergunta
          </Button>
        </div>
      </div>
      <div className="space-y-4">
        {questions.map((q, qIndex) => (
          <Card key={qIndex} className="border-primary/20">
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <Label className="text-sm font-medium">Pergunta {qIndex + 1}</Label>
                <div className="flex items-center gap-2">
                  <Select
                    value={q.questionType}
                    onValueChange={(v) =>
                      updateQuestion(qIndex, "questionType", v as QuestionTypeOption)
                    }
                  >
                    <SelectTrigger className="h-8 w-[195px] text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="multiple_choice">
                        <span className="flex items-center gap-1.5">
                          <ListChecks className="h-3.5 w-3.5" /> Múltipla Escolha
                        </span>
                      </SelectItem>
                      <SelectItem value="short_answer">
                        <span className="flex items-center gap-1.5">
                          <AlignLeft className="h-3.5 w-3.5" /> Pergunta Aberta
                        </span>
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={savingIndex === qIndex}
                    onClick={() => handleSaveToBank(q, qIndex)}
                    className="h-7 px-2 text-[11px] gap-1 text-primary"
                  >
                    <BookmarkPlus className="h-3.5 w-3.5" />
                    {savingIndex === qIndex ? "A guardar..." : "Guardar no Banco"}
                  </Button>
                  {questions.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive"
                      onClick={() => removeQuestion(qIndex)}
                    >
                      <Trash2 className="h-3 w-3" />
                    </Button>
                  )}
                </div>
              </div>

              <Input
                value={q.title}
                onChange={(e) => updateQuestion(qIndex, "title", e.target.value)}
                placeholder="Escreve o enunciado da pergunta..."
              />

              <div className="flex items-center gap-2">
                <Label className="text-xs whitespace-nowrap">Cotação (pontos)</Label>
                <Input
                  type="number"
                  min="0.5"
                  step="0.5"
                  value={q.points}
                  onChange={(e) =>
                    updateQuestion(qIndex, "points", parseFloat(e.target.value) || defaultPoints)
                  }
                  className="w-20 text-sm"
                />
              </div>

              {q.questionType === "short_answer" ? (
                <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground flex items-start gap-2">
                  <AlignLeft className="h-4 w-4 text-primary shrink-0 mt-0.5" />
                  <span>
                    <strong>Resposta aberta:</strong> o estudante terá um campo de texto livre para
                    desenvolver a resposta. Após a submissão, poderá atribuir a cotação e feedback em{" "}
                    <em>Corrigir Respostas</em>.
                  </span>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label className="text-xs text-muted-foreground">
                    Opções (clica no círculo verde para marcar a opção correta)
                  </Label>
                  {q.options.map((o, oIndex) => (
                    <div key={oIndex} className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setCorrectOption(qIndex, oIndex)}
                        className={`h-5 w-5 rounded-full border-2 flex items-center justify-center flex-shrink-0 transition-colors ${
                          o.isCorrect ? "border-green-500 bg-green-500" : "border-gray-300"
                        }`}
                      >
                        {o.isCorrect && <CheckCircle2 className="h-3 w-3 text-white" />}
                      </button>
                      <Input
                        value={o.text}
                        onChange={(e) => updateOption(qIndex, oIndex, e.target.value)}
                        placeholder={`Opção ${oIndex + 1}`}
                        className="text-sm"
                      />
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      <QuestionBankDialog
        open={bankOpen}
        onOpenChange={setBankOpen}
        subjectId={subjectId}
        onImportQuestions={handleImportFromBank}
      />
    </div>
  );
}
