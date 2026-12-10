import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";

// Auth pages
import LoginPage from "./pages/auth/LoginPage";
import RegisterPage from "./pages/auth/RegisterPage";
import ForgotPasswordPage from "./pages/auth/ForgotPasswordPage";
import ResetPasswordPage from "./pages/auth/ResetPasswordPage";
import CoursesPage from "./pages/public/CoursesPage";

// Admin pages
import AdminDashboard from "./pages/admin/AdminDashboard";
import AdminCourses from "./pages/admin/AdminCourses";
import AdminSubjects from "./pages/admin/AdminSubjects";
import AdminProfessors from "./pages/admin/AdminProfessors";
import AdminStudents from "./pages/admin/AdminStudents";
import AdminExams from "./pages/admin/AdminExams";
import AdminStats from "./pages/admin/AdminStats";
import AdminLogs from "./pages/admin/AdminLogs";
import AdminExamPhotos from "./pages/admin/AdminExamPhotos";
import AdminIdentityVerifications from "./pages/admin/AdminIdentityVerifications";
import AdminSettings from "./pages/admin/AdminSettings";
import AdminCurriculumEngine from "./pages/admin/AdminCurriculumEngine";

// Professor pages
import ProfessorDashboard from "./pages/professor/ProfessorDashboard";
import ProfessorSubjects from "./pages/professor/ProfessorSubjects";
import ProfessorModules from "./pages/professor/ProfessorModules";
import ProfessorMaterials from "./pages/professor/ProfessorMaterials";
import ProfessorTests from "./pages/professor/ProfessorTests";
import ProfessorExams from "./pages/professor/ProfessorExams";
import ProfessorGrades from "./pages/professor/ProfessorGrades";
import ProfessorMonitor from "./pages/professor/ProfessorMonitor";
import ProfessorSelfAssessments from "./pages/professor/ProfessorSelfAssessments";
import ForumPage from "./pages/shared/ForumPage";

// Student pages
import StudentDashboard from "./pages/student/StudentDashboard";
import StudentSubjects from "./pages/student/StudentSubjects";
import StudentModules from "./pages/student/StudentModules";
import StudentClasses from "./pages/student/StudentClasses";
import StudentTests from "./pages/student/StudentTests";
import StudentExams from "./pages/student/StudentExams";
import StudentResults from "./pages/student/StudentResults";
import StudentHistory from "./pages/student/StudentHistory";
import StudentCourseEnrollment from "./pages/student/StudentCourseEnrollment";
import StudentSelfAssessments from "./pages/student/StudentSelfAssessments";
import StudentCalendar from "./pages/student/StudentCalendar";
import UpcomingClassesPage from "./pages/student/UpcomingClassesPage";
import ExamSession from "./pages/student/ExamSession";
import ManageClassesPage from "./pages/shared/ManageClassesPage";
import AcademicCalendarPage from "./pages/shared/AcademicCalendarPage";
import NotificationsHistoryPage from "./pages/shared/NotificationsHistoryPage";
import ClassDetailRoutePage from "./pages/shared/ClassDetailRoutePage";

import Index from "./pages/Index";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

function RoleRedirect() {
  const { user, roles, loading, isFaciallyVerified } = useAuth();
  if (loading) return <div className="min-h-screen flex items-center justify-center bg-background"><div className="h-10 w-10 rounded-lg gradient-accent animate-pulse" /></div>;
  if (!user) return <Index />;
  if (roles.includes("admin")) return <Navigate to="/admin" replace />;
  if (roles.includes("professor")) return <Navigate to="/professor" replace />;
  if (roles.includes("student")) {
    return isFaciallyVerified ? <Navigate to="/student" replace /> : <Index />;
  }
  return <Index />;
}

const App = () => (
  <ThemeProvider>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <AuthProvider>
          <Routes>
            <Route path="/" element={<RoleRedirect />} />
            <Route path="/home" element={<Index />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/courses" element={<CoursesPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />

            {/* Admin routes */}
            <Route path="/admin" element={<ProtectedRoute requiredRole="admin"><AdminDashboard /></ProtectedRoute>} />
            <Route path="/admin/courses" element={<ProtectedRoute requiredRole="admin"><AdminCourses /></ProtectedRoute>} />
            <Route path="/admin/curriculum" element={<ProtectedRoute requiredRole="admin"><AdminCurriculumEngine /></ProtectedRoute>} />
            <Route path="/admin/subjects" element={<ProtectedRoute requiredRole="admin"><AdminSubjects /></ProtectedRoute>} />
            <Route path="/admin/classes" element={<ProtectedRoute requiredRole="admin"><ManageClassesPage /></ProtectedRoute>} />
            <Route path="/admin/calendar" element={<ProtectedRoute requiredRole="admin"><AcademicCalendarPage /></ProtectedRoute>} />
            <Route path="/admin/professors" element={<ProtectedRoute requiredRole="admin"><AdminProfessors /></ProtectedRoute>} />
            <Route path="/admin/students" element={<ProtectedRoute requiredRole="admin"><AdminStudents /></ProtectedRoute>} />
            <Route path="/admin/exams" element={<ProtectedRoute requiredRole="admin"><AdminExams /></ProtectedRoute>} />
            <Route path="/admin/stats" element={<ProtectedRoute requiredRole="admin"><AdminStats /></ProtectedRoute>} />
            <Route path="/admin/logs" element={<ProtectedRoute requiredRole="admin"><AdminLogs /></ProtectedRoute>} />
            <Route path="/admin/verificacoes-identidade" element={<ProtectedRoute requiredRole="admin"><AdminIdentityVerifications /></ProtectedRoute>} />
            <Route path="/admin/exam-photos" element={<ProtectedRoute requiredRole="admin"><AdminExamPhotos /></ProtectedRoute>} />
            <Route path="/admin/settings" element={<ProtectedRoute requiredRole="admin"><AdminSettings /></ProtectedRoute>} />

            {/* Professor routes */}
            <Route path="/professor" element={<ProtectedRoute requiredRole="professor"><ProfessorDashboard /></ProtectedRoute>} />
            <Route path="/professor/subjects" element={<ProtectedRoute requiredRole="professor"><ProfessorSubjects /></ProtectedRoute>} />
            <Route path="/professor/classes" element={<ProtectedRoute requiredRole="professor"><ManageClassesPage /></ProtectedRoute>} />
            <Route path="/professor/calendar" element={<ProtectedRoute requiredRole="professor"><AcademicCalendarPage /></ProtectedRoute>} />
            <Route path="/professor/modules" element={<ProtectedRoute requiredRole="professor"><ProfessorModules /></ProtectedRoute>} />
            <Route path="/professor/materials" element={<ProtectedRoute requiredRole="professor"><ProfessorMaterials /></ProtectedRoute>} />
            <Route path="/professor/self-assessments" element={<ProtectedRoute requiredRole="professor"><ProfessorSelfAssessments /></ProtectedRoute>} />
            <Route path="/professor/tests" element={<ProtectedRoute requiredRole="professor"><ProfessorTests /></ProtectedRoute>} />
            <Route path="/professor/exams" element={<ProtectedRoute requiredRole="professor"><ProfessorExams /></ProtectedRoute>} />
            <Route path="/professor/forum" element={<ProtectedRoute requiredRole="professor"><ForumPage role="professor" /></ProtectedRoute>} />
            <Route path="/professor/grades" element={<ProtectedRoute requiredRole="professor"><ProfessorGrades /></ProtectedRoute>} />
            <Route path="/professor/monitor" element={<ProtectedRoute requiredRole="professor"><ProfessorMonitor /></ProtectedRoute>} />

            {/* Student routes */}
            <Route path="/student" element={<ProtectedRoute requiredRole="student"><StudentDashboard /></ProtectedRoute>} />
            <Route path="/student/enroll" element={<ProtectedRoute requiredRole="student"><StudentCourseEnrollment /></ProtectedRoute>} />
            <Route path="/student/subjects" element={<ProtectedRoute requiredRole="student"><StudentSubjects /></ProtectedRoute>} />
            <Route path="/student/modules" element={<ProtectedRoute requiredRole="student"><StudentModules /></ProtectedRoute>} />
            <Route path="/student/classes" element={<ProtectedRoute requiredRole="student"><StudentClasses /></ProtectedRoute>} />
            <Route path="/student/upcoming-classes" element={<ProtectedRoute requiredRole="student"><UpcomingClassesPage /></ProtectedRoute>} />
            <Route path="/student/self-assessments" element={<ProtectedRoute requiredRole="student"><StudentSelfAssessments /></ProtectedRoute>} />
            <Route path="/student/forum" element={<ProtectedRoute requiredRole="student"><ForumPage role="student" /></ProtectedRoute>} />
            <Route path="/student/tests" element={<ProtectedRoute requiredRole="student"><StudentTests /></ProtectedRoute>} />
            <Route path="/student/exams" element={<ProtectedRoute requiredRole="student"><StudentExams /></ProtectedRoute>} />
            <Route path="/student/exam/:testId" element={<ProtectedRoute requiredRole="student"><ExamSession /></ProtectedRoute>} />
            <Route path="/student/test/:id" element={<ProtectedRoute requiredRole="student"><ExamSession /></ProtectedRoute>} />
            <Route path="/student/results" element={<ProtectedRoute requiredRole="student"><StudentResults /></ProtectedRoute>} />
            <Route path="/student/history" element={<ProtectedRoute requiredRole="student"><StudentHistory /></ProtectedRoute>} />
            <Route path="/student/calendar" element={<ProtectedRoute requiredRole="student"><StudentCalendar /></ProtectedRoute>} />

            {/* Shared authenticated routes (all roles) */}
            <Route path="/notifications" element={<ProtectedRoute><NotificationsHistoryPage /></ProtectedRoute>} />
            <Route path="/aulas/:id" element={<ProtectedRoute><ClassDetailRoutePage /></ProtectedRoute>} />

            <Route path="*" element={<NotFound />} />
          </Routes>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </ThemeProvider>
);

export default App;