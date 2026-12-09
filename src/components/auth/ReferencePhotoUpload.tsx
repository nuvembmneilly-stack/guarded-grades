import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Camera, Upload, CheckCircle2, User, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/contexts/AuthContext";

interface ReferencePhotoUploadProps {
  userId: string;
  currentPhotoUrl?: string | null;
  onPhotoUpdated?: (newUrl: string) => void;
}

export function ReferencePhotoUpload({
  userId,
  currentPhotoUrl,
  onPhotoUpdated,
}: ReferencePhotoUploadProps) {
  const { toast } = useToast();
  const { user, refreshProfile } = useAuth();
  const [photoUrl, setPhotoUrl] = useState<string | null>(currentPhotoUrl || null);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    setPhotoUrl(currentPhotoUrl || null);
  }, [currentPhotoUrl]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      input.value = "";
      toast({
        title: "Arquivo inválido",
        description: "Seleciona um arquivo de imagem (JPG, PNG).",
        variant: "destructive",
      });
      return;
    }

    setUploading(true);
    try {
      const ext = file.name.split(".").pop() || "jpg";
      const path = `reference_photos/${userId}/${Date.now()}.${ext}`;

      // Tentar upload para o bucket 'materials' ou 'exam_photos'
      const { error: uploadError } = await supabase.storage
        .from("materials")
        .upload(path, file, { contentType: file.type, upsert: true });

      let publicUrl = "";
      if (!uploadError) {
        const { data } = supabase.storage.from("materials").getPublicUrl(path);
        publicUrl = data.publicUrl;
      } else {
        // Fallback para dataUrl local se o storage estiver restrito
        publicUrl = await new Promise<string>((resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => resolve(reader.result as string);
          reader.readAsDataURL(file);
        });
      }

      // Atualizar o perfil existente ou criar o registo se ainda não existir
      const { data: updatedRows, error: updateError } = await (supabase as any)
        .from("profiles")
        .update({
          reference_photo_url: publicUrl,
          avatar_url: publicUrl,
        })
        .eq("id", userId)
        .select("id, reference_photo_url, avatar_url");

      if (updateError) throw updateError;

      if (!updatedRows || updatedRows.length === 0) {
        const fallbackName =
          (user?.user_metadata?.full_name as string | undefined)?.trim() ||
          user?.email?.split("@")[0] ||
          "Utilizador";

        const { data: upsertedProfile, error: upsertError } = await (supabase as any)
          .from("profiles")
          .upsert(
            {
              id: userId,
              email: user?.email ?? null,
              full_name: fallbackName,
              reference_photo_url: publicUrl,
              avatar_url: publicUrl,
            },
            { onConflict: "id" }
          )
          .select("id, reference_photo_url, avatar_url")
          .single();

        if (upsertError || !upsertedProfile) {
          throw upsertError || new Error("Não foi possível persistir a foto de referência no perfil.");
        }
      }

      setPhotoUrl(publicUrl);
      await refreshProfile();
      if (onPhotoUpdated) onPhotoUpdated(publicUrl);

      toast({
        title: "Foto de Referência Registada!",
        description: "A tua foto oficial para verificação facial foi atualizada com sucesso.",
      });
    } catch (err: any) {
      console.error("Erro ao atualizar foto de referência:", err);
      toast({
        title: "Erro no envio",
        description: err?.message || "Não foi possível guardar a foto.",
        variant: "destructive",
      });
    } finally {
      input.value = "";
      setUploading(false);
    }
  };

  return (
    <Card className="border-primary/25 bg-gradient-to-br from-primary/5 via-card to-card overflow-hidden shadow-sm">
      <CardContent className="p-4 sm:p-5 flex flex-col sm:flex-row items-center gap-4">
        <div className="relative h-20 w-20 rounded-2xl overflow-hidden bg-slate-900 border-2 border-primary/70 shadow-md shrink-0 flex items-center justify-center">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt="Foto de Referência Oficial"
              className="w-full h-full object-cover"
            />
          ) : (
            <User className="h-10 w-10 text-slate-400" />
          )}
          <div className="absolute bottom-0 inset-x-0 bg-primary/90 py-0.5 text-center">
            <span className="text-[9px] font-bold text-primary-foreground uppercase tracking-wider">OFICIAL</span>
          </div>
        </div>

        <div className="flex-1 space-y-1 text-center sm:text-left">
          <div className="flex items-center justify-center sm:justify-start gap-2">
            <h4 className="font-semibold text-sm text-foreground">Foto de Referência Facial</h4>
            {photoUrl ? (
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20 text-[10px] gap-1">
                <CheckCircle2 className="h-3 w-3" /> Verificada
              </Badge>
            ) : (
              <Badge variant="outline" className="text-amber-700 dark:text-amber-300 border-amber-500/40 text-[10px]">
                Pendente
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Utilizada pela IA de Reconhecimento Facial para validar a tua identidade durante as provas de exames.
          </p>
        </div>

        <div className="shrink-0 w-full sm:w-auto">
          <label className="cursor-pointer block">
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleFileChange}
              disabled={uploading}
            />
            <Button
              size="sm"
              variant={photoUrl ? "outline" : "default"}
              className={`w-full sm:w-auto gap-2 text-xs font-medium ${
                !photoUrl ? "bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm" : ""
              }`}
              disabled={uploading}
              asChild
            >
              <span>
                {uploading ? (
                  <Camera className="h-3.5 w-3.5 animate-spin" />
                ) : photoUrl ? (
                  <Upload className="h-3.5 w-3.5 text-primary" />
                ) : (
                  <ShieldCheck className="h-3.5 w-3.5" />
                )}
                {uploading
                  ? "A enviar..."
                  : photoUrl
                  ? "Atualizar Foto"
                  : "Carregar Foto de Referência"}
              </span>
            </Button>
          </label>
        </div>
      </CardContent>
    </Card>
  );
}
