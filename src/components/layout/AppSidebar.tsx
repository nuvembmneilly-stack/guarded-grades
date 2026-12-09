import {
  LayoutDashboard, BookOpen, Users, GraduationCap, FileText,
  Settings, BarChart3, Shield, Camera, ClipboardList,
  FolderOpen, MessageSquare, Upload, PenTool, Monitor,
  Download, Play, Award, History, LogOut, ClipboardCheck, UserPlus, CalendarDays, ShieldCheck, Layers, Video, Bell
} from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Sidebar, SidebarContent, SidebarGroup, SidebarGroupContent,
  SidebarGroupLabel, SidebarMenu, SidebarMenuButton, SidebarMenuItem,
  SidebarFooter, SidebarHeader, useSidebar,
} from "@/components/ui/sidebar";

interface AppSidebarProps {
  role: "admin" | "professor" | "student";
}

const adminItems = [
  { title: "Dashboard", url: "/admin", icon: LayoutDashboard },
  { title: "Cursos", url: "/admin/courses", icon: BookOpen },
  { title: "Motor Curricular", url: "/admin/curriculum", icon: Layers },
  { title: "Disciplinas", url: "/admin/subjects", icon: FolderOpen },
  { title: "Gestão de Aulas", url: "/admin/classes", icon: Video },
  { title: "Calendário Académico", url: "/admin/calendar", icon: CalendarDays },
  { title: "Professores", url: "/admin/professors", icon: Users },
  { title: "Estudantes", url: "/admin/students", icon: GraduationCap },
  { title: "Exames", url: "/admin/exams", icon: ClipboardList },
  { title: "Estatísticas", url: "/admin/stats", icon: BarChart3 },
  { title: "Logs de Acesso", url: "/admin/logs", icon: Shield },
  { title: "Verificação de Identidade", url: "/admin/verificacoes-identidade", icon: ShieldCheck },
  { title: "Fotos de Exames", url: "/admin/exam-photos", icon: Camera },
  { title: "Notificações", url: "/notifications", icon: Bell },
  { title: "Configurações", url: "/admin/settings", icon: Settings },
];

const professorItems = [
  { title: "Dashboard", url: "/professor", icon: LayoutDashboard },
  { title: "Disciplinas", url: "/professor/subjects", icon: BookOpen },
  { title: "Gestão de Aulas", url: "/professor/classes", icon: Video },
  { title: "Calendário Académico", url: "/professor/calendar", icon: CalendarDays },
  { title: "Módulos", url: "/professor/modules", icon: FolderOpen },
  { title: "Materiais", url: "/professor/materials", icon: Upload },
  { title: "Autoavaliações", url: "/professor/self-assessments", icon: ClipboardCheck },
  { title: "Testes", url: "/professor/tests", icon: PenTool },
  { title: "Exames", url: "/professor/exams", icon: ClipboardList },
  { title: "Fórum", url: "/professor/forum", icon: MessageSquare },
  { title: "Notas", url: "/professor/grades", icon: FileText },
  { title: "Monitoramento", url: "/professor/monitor", icon: Monitor },
  { title: "Notificações", url: "/notifications", icon: Bell },
];

const studentItems = [
  { title: "Dashboard", url: "/student", icon: LayoutDashboard },
  { title: "Inscrição", url: "/student/enroll", icon: UserPlus },
  { title: "Disciplinas", url: "/student/subjects", icon: BookOpen },
  { title: "Módulos", url: "/student/modules", icon: Download },
  { title: "Próximas Aulas", url: "/student/upcoming-classes", icon: Video },
  { title: "Aulas", url: "/student/classes", icon: Play },
  { title: "Calendário Académico", url: "/student/calendar", icon: CalendarDays },
  { title: "Autoavaliações", url: "/student/self-assessments", icon: ClipboardCheck },
  { title: "Fórum", url: "/student/forum", icon: MessageSquare },
  { title: "Testes", url: "/student/tests", icon: PenTool },
  { title: "Exames", url: "/student/exams", icon: ClipboardList },
  { title: "Resultados", url: "/student/results", icon: Award },
  { title: "Histórico", url: "/student/history", icon: History },
  { title: "Notificações", url: "/notifications", icon: Bell },
];

const itemsByRole = { admin: adminItems, professor: professorItems, student: studentItems };
const titleByRole = { admin: "Administração", professor: "Área do Professor", student: "Área do Estudante" };

export function AppSidebar({ role }: AppSidebarProps) {
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const location = useLocation();
  const navigate = useNavigate();
  const items = itemsByRole[role];

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="p-4">
        {!collapsed && (
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg gradient-accent flex items-center justify-center">
              <GraduationCap className="h-5 w-5 text-secondary-foreground" />
            </div>
            <div>
              <h2 className="text-sm font-heading font-bold text-sidebar-foreground">UniOnline</h2>
              <p className="text-[11px] text-sidebar-foreground/60">{titleByRole[role]}</p>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="flex justify-center">
            <div className="h-8 w-8 rounded-lg gradient-accent flex items-center justify-center">
              <GraduationCap className="h-4 w-4 text-secondary-foreground" />
            </div>
          </div>
        )}
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel className="text-sidebar-foreground/50 text-[10px] uppercase tracking-wider">
            {role === "admin" ? "Administração" : "Menu"}
          </SidebarGroupLabel>
          <SidebarGroupContent>
            <SidebarMenu>
              {items.map((item) => {
                const isActive = location.pathname === item.url;
                return (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild isActive={isActive}>
                      <NavLink to={item.url} end activeClassName="bg-sidebar-accent text-sidebar-primary">
                        <item.icon className="h-4 w-4" />
                        {!collapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {role === "admin" && (
          <SidebarGroup>
            <SidebarGroupLabel className="text-sidebar-foreground/50 text-[10px] uppercase tracking-wider">
              Gestão Docente
            </SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {professorItems.map((item) => {
                  const isActive = location.pathname === item.url;
                  return (
                    <SidebarMenuItem key={`admin-prof-${item.url}`}>
                      <SidebarMenuButton asChild isActive={isActive}>
                        <NavLink to={item.url} end activeClassName="bg-sidebar-accent text-sidebar-primary">
                          <item.icon className="h-4 w-4" />
                          {!collapsed && <span>{item.title}</span>}
                        </NavLink>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        )}
      </SidebarContent>
      <SidebarFooter className="p-3">
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton onClick={async () => {
              const { supabase } = await import("@/integrations/supabase/client");
              await supabase.auth.signOut();
              navigate("/login");
            }} className="text-sidebar-foreground/60 hover:text-sidebar-foreground">
              <LogOut className="h-4 w-4" />
              {!collapsed && <span>Sair</span>}
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </Sidebar>
  );
}
