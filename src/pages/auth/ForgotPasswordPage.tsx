import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { GraduationCap, Mail, ArrowLeft } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const { resetPassword } = useAuth();
  const { toast } = useToast();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    const { error } = await resetPassword(email);
    setLoading(false);
    if (error) {
      toast({ title: "Erro", description: error.message, variant: "destructive" });
    } else {
      setSent(true);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-14 w-14 rounded-2xl gradient-accent mb-4 shadow-glow">
            <GraduationCap className="h-7 w-7 text-secondary-foreground" />
          </div>
          <h1 className="text-3xl font-heading font-bold">Uni<span className="text-secondary">Online</span></h1>
        </div>
        <Card className="shadow-elevated">
          <CardHeader><CardTitle className="font-heading text-xl">Recuperar Password</CardTitle></CardHeader>
          <CardContent>
            {sent ? (
              <div className="text-center py-4">
                <Mail className="h-10 w-10 text-secondary mx-auto mb-3" />
                <p className="text-sm text-muted-foreground">Enviámos um link de recuperação para <strong>{email}</strong>.</p>
                <Link to="/login"><Button variant="outline" className="mt-4 gap-2"><ArrowLeft className="h-4 w-4" /> Voltar ao Login</Button></Link>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <Label>Email</Label>
                  <Input type="email" placeholder="seu@email.com" value={email} onChange={e => setEmail(e.target.value)} required />
                </div>
                <Button type="submit" className="w-full" disabled={loading}>{loading ? "A enviar..." : "Enviar Link"}</Button>
                <Link to="/login" className="block text-center text-sm text-muted-foreground hover:text-foreground">
                  <ArrowLeft className="h-3 w-3 inline mr-1" /> Voltar ao login
                </Link>
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
