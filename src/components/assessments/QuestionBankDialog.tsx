import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { CheckCircle2, Search, Trash2, BookOpen, Plus } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import type { DraftQuestion } from "./QuestionBuilderList";

interface QuestionBankDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  subjectId?: string;
  onImportQuestions: (questions: DraftQuestion[]) => void;
}

export function QuestionBankDialog({
  open,
  onOpenChange,
  subjectId,
  onImportQuestions,
}: QuestionBankDialogProps) {
  const { toast } = useToast();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["question-bank", subjectId || "all"],
    queryFn: async () => {
      let query = (supabase as any)
        .from("question_bank")
        .select("*, subjects(name)")
        .order("created_at", { ascending: false })
        .limit(100);
      if (subjectId) {
        query = query.or(`subject_id.eq.${subjectId},subject_id.is.null`);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: open,
  });

  const filtered = (items as any[]).filter((item) => {
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      item.title?.toLowerCase().includes(q) ||
      item.subjects?.name?.toLowerCase().includes(q)
    );
  });

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleDeleteBankItem = async (id: string) => {
    const { error } = await (supabase as any).from("question_bank").delete().eq("id", id);
    if (error) {
      toast({ title: "Erro ao remover do banco", description: error.message, variant: "destructive" });
      return;
    }
    setSelectedIds((prev) => prev.filter((x) => x !== id));
    qc.invalidateQueries({ queryKey: ["question-bank"] });
    toast({ title: "Questão removida do banco" });
  };

  const handleImport = () => {
    const chosen = (items as any[]).filter((it) => selectedIds.includes(it.id));
    if (chosen.length === 0) return;

    const drafts: DraftQuestion[] = chosen.map((it) => {
      const opts = Array.isArray(it.options) && it.options.length > 0
        ? it.options.map((o: any) => ({
            text: String(o.text || ""),
            isCorrect: Boolean(o.isCorrect),
          }))
        : [
            { text: "", isCorrect: true },
            { text: "", isCorrect: false },
            { text: "", isCorrect: false },
            { text: "", isCorrect: false },
          ];
      return {
        title: it.title || "",
        points: Number(it.points) || 1,
        questionType: it.question_type === "short_answer" ? "short_answer" : "multiple_choice",
        options: opts,
      };
    });

    onImportQuestions(drafts);
    setSelectedIds([]);
    onOpenChange(false);
    toast({ title: `${drafts.length} questão(ões) importada(s) do banco` });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-primary" /> Banco de Questões Reutilizáveis
          </DialogTitle>
          <DialogDescription className="text-xs">
            Seleciona questões guardadas anteriormente para inserir diretamente nesta avaliação.
          </DialogDescription>
        </DialogHeader>

        <div className="relative">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Pesquisar enunciado ou disciplina..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs"
          />
        </div>

        <div className="space-y-2.5 max-h-[50vh] overflow-y-auto pr-1">
          {isLoading ? (
            <p className="text-xs text-muted-foreground text-center py-6">A carregar banco de questões...</p>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-8">
              Nenhuma questão guardada no banco ainda. Podes guardar qualquer questão clicando em &quot;Guardar no Banco&quot;.
            </p>
          ) : (
            filtered.map((item: any) => {
              const selected = selectedIds.includes(item.id);
              return (
                <Card
                  key={item.id}
                  onClick={() => toggleSelect(item.id)}
                  className={`cursor-pointer transition-all border ${
                    selected ? "border-primary bg-primary/5" : "hover:bg-muted/40"
                  }`}
                >
                  <CardContent className="p-3.5 flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {selected && <CheckCircle2 className="h-4 w-4 text-primary shrink-0" />}
                        <p className="text-sm font-medium">{item.title}</p>
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <Badge variant="secondary" className="text-[10px]">
                          {item.question_type === "short_answer" ? "Pergunta Aberta" : "Múltipla Escolha"}
                        </Badge>
                        <Badge variant="outline" className="text-[10px]">{item.points || 1} pt</Badge>
                        {item.subjects?.name && (
                          <span className="text-[11px] text-muted-foreground">{item.subjects.name}</span>
                        )}
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-7 w-7 text-destructive shrink-0"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteBankItem(item.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </CardContent>
                </Card>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between pt-2 border-t">
          <span className="text-xs text-muted-foreground">
            {selectedIds.length} selecionada(s)
          </span>
          <div className="flex gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="button" size="sm" disabled={selectedIds.length === 0} onClick={handleImport} className="gap-1">
              <Plus className="h-3.5 w-3.5" /> Importar Selecionadas
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
