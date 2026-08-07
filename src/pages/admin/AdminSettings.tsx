import { DashboardLayout } from "@/components/layout/DashboardLayout";
import { PageHeader } from "@/components/dashboard/StatsCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Settings, Shield } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

export default function AdminSettings() {
  const [platformName, setPlatformName] = useState("UniOnline");
  const [contactEmail, setContactEmail] = useState("admin@uni.pt");
  const [webcamRequired, setWebcamRequired] = useState(true);
  const [tabDetection, setTabDetection] = useState(true);
  const [copyBlock, setCopyBlock] = useState(true);
  const [periodicPhoto, setPeriodicPhoto] = useState(true);

  return (
    <DashboardLayout role="admin">
      <PageHeader title="Configurações" subtitle="Configurar a plataforma" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-4xl">
        <Card>
          <CardHeader><CardTitle className="font-heading text-base flex items-center gap-2"><Settings className="h-4 w-4 text-secondary" /> Geral</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs">Nome da Plataforma</Label>
              <Input value={platformName} onChange={(e) => setPlatformName(e.target.value)} className="h-9" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Email de Contacto</Label>
              <Input value={contactEmail} onChange={(e) => setContactEmail(e.target.value)} className="h-9" />
            </div>
            <Button size="sm" onClick={() => toast.success("Configurações guardadas!")}>Guardar</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="font-heading text-base flex items-center gap-2"><Shield className="h-4 w-4 text-secondary" /> Segurança de Exames</CardTitle></CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <Label className="text-xs">Webcam obrigatória</Label>
              <Switch checked={webcamRequired} onCheckedChange={setWebcamRequired} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Deteção de saída de aba</Label>
              <Switch checked={tabDetection} onCheckedChange={setTabDetection} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Bloqueio de cópia/cola</Label>
              <Switch checked={copyBlock} onCheckedChange={setCopyBlock} />
            </div>
            <div className="flex items-center justify-between">
              <Label className="text-xs">Foto a cada 30s</Label>
              <Switch checked={periodicPhoto} onCheckedChange={setPeriodicPhoto} />
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
