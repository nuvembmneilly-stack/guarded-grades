import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Settings, Shield, Globe, Camera, Eye, Copy, Save, AlertTriangle, Clock, Palette, Bell } from "lucide-react";
import { useState, useEffect } from "react";
import { motion } from "framer-motion";
import { toast } from "sonner";
import { usePlatformSettings } from "@/lib/platformSettings";
import { ThemeSwitcher } from "@/components/theme/ThemeSwitcher";
import { PushNotificationToggle } from "@/components/notifications/PushNotificationToggle";

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 20 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.4, delay },
});

export default function AdminSettings() {
  const { settings, updateSettings } = usePlatformSettings();

  const [platformName, setPlatformName] = useState(settings.platformName);
  const [contactEmail, setContactEmail] = useState(settings.contactEmail);
  const [webcamRequired, setWebcamRequired] = useState(settings.webcamRequired);
  const [tabDetection, setTabDetection] = useState(settings.tabDetection);
  const [copyBlock, setCopyBlock] = useState(settings.copyBlock);
  const [periodicPhoto, setPeriodicPhoto] = useState(settings.periodicPhoto);
  const [photoIntervalSeconds, setPhotoIntervalSeconds] = useState(settings.photoIntervalSeconds || 30);
  const [maxTabSwitches, setMaxTabSwitches] = useState(settings.maxTabSwitches || 3);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    setPlatformName(settings.platformName);
    setContactEmail(settings.contactEmail);
    setWebcamRequired(settings.webcamRequired);
    setTabDetection(settings.tabDetection);
    setCopyBlock(settings.copyBlock);
    setPeriodicPhoto(settings.periodicPhoto);
    setPhotoIntervalSeconds(settings.photoIntervalSeconds || 30);
    setMaxTabSwitches(settings.maxTabSwitches || 3);
  }, [settings]);

  const handleSaveGeneral = async () => {
    setIsSaving(true);
    try {
      await updateSettings({
        platformName,
        contactEmail,
      });
      toast.success("Definições gerais guardadas com sucesso!");
    } catch {
      toast.error("Erro ao guardar definições gerais.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveSecurity = async () => {
    setIsSaving(true);
    try {
      await updateSettings({
        webcamRequired,
        tabDetection,
        copyBlock,
        periodicPhoto,
        photoIntervalSeconds: Number(photoIntervalSeconds) || 30,
        maxTabSwitches: Number(maxTabSwitches) || 3,
      });
      toast.success("Regras de segurança e proctoring aplicadas globalmente!");
    } catch {
      toast.error("Erro ao guardar regras de segurança.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Configurações" subtitle="Personalização visual, definições gerais e parâmetros de segurança da plataforma" />

      {/* Personalização de Tema */}
      <motion.div {...fadeUp(0)} className="mb-6 max-w-5xl">
        <Card className="shadow-card">
          <CardHeader className="border-b pb-3">
            <CardTitle className="font-heading text-base flex items-center gap-2">
              <Palette className="h-5 w-5 text-primary" />
              Aparência & Personalização de Tema
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <ThemeSwitcher variant="cards" />
          </CardContent>
        </Card>
      </motion.div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl">
        {/* General Settings */}
        <motion.div {...fadeUp(0)}>
          <Card className="shadow-card h-full">
            <CardHeader className="border-b pb-3">
              <CardTitle className="font-heading text-base flex items-center gap-2">
                <Globe className="h-5 w-5 text-primary" />
                Definições Gerais da Plataforma
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-5 pt-5">
              <div className="space-y-2">
                <Label className="text-xs font-medium">Nome da Plataforma</Label>
                <Input value={platformName} onChange={(e) => setPlatformName(e.target.value)} className="h-9" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-medium">Email de Contacto e Suporte</Label>
                <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="h-9" />
              </div>
              <Button size="sm" onClick={handleSaveGeneral} disabled={isSaving} className="gap-2 shadow-sm">
                <Save className="h-4 w-4" /> Guardar Alterações
              </Button>
            </CardContent>
          </Card>
        </motion.div>

        {/* Security / Proctoring Settings */}
        <motion.div {...fadeUp(0.1)}>
          <Card className="shadow-card h-full">
            <CardHeader className="border-b pb-3">
              <CardTitle className="font-heading text-base flex items-center gap-2">
                <Shield className="h-5 w-5 text-emerald-600" />
                Segurança & Proctoring dos Exames
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 pt-5">
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors">
                <div className="space-y-0.5">
                  <Label className="text-xs font-medium flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-muted-foreground" />
                    Webcam obrigatória durante exames
                  </Label>
                  <p className="text-[11px] text-muted-foreground">Exige a verificação da câmara antes de iniciar</p>
                </div>
                <Switch checked={webcamRequired} onCheckedChange={setWebcamRequired} />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors">
                <div className="space-y-0.5">
                  <Label className="text-xs font-medium flex items-center gap-1.5">
                    <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                    Deteção de troca de aba / janela
                  </Label>
                  <p className="text-[11px] text-muted-foreground">Regista alertas se o estudante mudar de separador</p>
                </div>
                <Switch checked={tabDetection} onCheckedChange={setTabDetection} />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors">
                <div className="space-y-0.5">
                  <Label className="text-xs font-medium flex items-center gap-1.5">
                    <Copy className="h-3.5 w-3.5 text-muted-foreground" />
                    Bloqueio de copiar e colar (Copy/Paste)
                  </Label>
                  <p className="text-[11px] text-muted-foreground">Desativa atalhos de teclado e menu de contexto</p>
                </div>
                <Switch checked={copyBlock} onCheckedChange={setCopyBlock} />
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/40 hover:bg-muted/60 transition-colors">
                <div className="space-y-0.5">
                  <Label className="text-xs font-medium flex items-center gap-1.5">
                    <Camera className="h-3.5 w-3.5 text-muted-foreground" />
                    Captura periódica de foto
                  </Label>
                  <p className="text-[11px] text-muted-foreground">Grava fotos durante os testes para análise de fraude</p>
                </div>
                <Switch checked={periodicPhoto} onCheckedChange={setPeriodicPhoto} />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1.5 p-3 rounded-lg border bg-background">
                  <Label className="text-xs font-medium flex items-center gap-1">
                    <Clock className="h-3 w-3 text-muted-foreground" />
                    Intervalo de Foto (segundos)
                  </Label>
                  <Input
                    type="number"
                    min="10"
                    max="180"
                    value={photoIntervalSeconds}
                    onChange={(e) => setPhotoIntervalSeconds(Number(e.target.value))}
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1.5 p-3 rounded-lg border bg-background">
                  <Label className="text-xs font-medium flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3 text-muted-foreground" />
                    Máximo Saídas de Aba
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    max="10"
                    value={maxTabSwitches}
                    onChange={(e) => setMaxTabSwitches(Number(e.target.value))}
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <Button size="sm" variant="secondary" onClick={handleSaveSecurity} disabled={isSaving} className="gap-2 shadow-sm w-full mt-2">
                <Save className="h-4 w-4" /> Guardar Regras de Segurança
              </Button>
            </CardContent>
          </Card>
        </motion.div>
      </div>

      {/* Notificações Push */}
      <motion.div {...fadeUp(0.15)} className="mt-6 max-w-5xl">
        <Card className="shadow-card">
          <CardHeader className="border-b pb-3">
            <CardTitle className="font-heading text-base flex items-center gap-2">
              <Bell className="h-5 w-5 text-primary" />
              Notificações Push & Lembretes de Aulas
            </CardTitle>
          </CardHeader>
          <CardContent className="pt-5">
            <PushNotificationToggle />
          </CardContent>
        </Card>
      </motion.div>
    </DashboardLayout>
  );
}
