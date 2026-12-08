import { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";

interface ProtectedRouteProps {
  children: ReactNode;
  requiredRole?: "admin" | "professor" | "student";
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const { user, roles, loading, isFaciallyVerified } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-center">
          <div className="h-10 w-10 rounded-lg gradient-accent animate-pulse mx-auto mb-3" />
          <p className="text-sm text-muted-foreground">A carregar...</p>
        </div>
      </div>
    );
  }

  if (!user) return <Navigate to="/login" replace />;

  const isAdmin = roles.includes("admin");
  const hasAccess =
    !requiredRole ||
    roles.includes(requiredRole) ||
    (isAdmin && requiredRole === "professor");

  if (!hasAccess) {
    // Redirect to the correct dashboard based on their actual role
    if (isAdmin) return <Navigate to="/admin" replace />;
    if (roles.includes("professor")) return <Navigate to="/professor" replace />;
    if (roles.includes("student")) return <Navigate to="/student" replace />;
    return <Navigate to="/" replace />;
  }

  // Controlo de acesso biométrico institucional: apenas estudantes puros necessitam de verificação facial (admins têm acesso livre)
  if (requiredRole === "student" && !isAdmin && roles.includes("student") && !isFaciallyVerified) {
    return <Navigate to="/login?require_verification=true" replace />;
  }

  return <>{children}</>;
}
