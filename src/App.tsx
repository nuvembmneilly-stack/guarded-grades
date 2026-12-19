import { lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { ThemeProvider } from "@/contexts/ThemeContext";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import Index from "./pages/Index";

// Auth & public pages (carregamento sob demanda por rota)
const LoginPage = lazy(() => import("./pages/auth/LoginPage"));
const RegisterPage = lazy(() => import("./pages/auth/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("./pages/auth/ForgotPasswordPage"));
const ResetPasswordPage = lazy(() => import("./pages/auth/ResetPasswordPage"));
const CoursesPage = lazy(() => import("./pages/public/CoursesPage"));

// Admin pages
const AdminDashboard = lazy(() => import("./pages/admin/AdminDashboard"));
const AdminCourses = lazy(() => import("./pages/admin/AdminCourses"));
const AdminSubjects = lazy(() => import("./pages/admin/AdminSubjects"));
const AdminProfessors = lazy(() => import("./pages/admin/AdminProfessors"));
const AdminStudents = lazy(() => import("./pages/admin/AdminStudents"));
const AdminExams = lazy(() => import("./pages/admin/AdminExams"));
const AdminStats = lazy(() => import("./pages/admin/AdminStats"));
const AdminLogs = lazy(() => import("./pages/admin/AdminLogs"));
const AdminExamPhotos = lazy(() => import("./pages/admin/AdminExamPhotos"));
const AdminIdentityVerifications = lazy(() => import("./pages/admin/AdminIdentityVerifications"));
const AdminSettings = lazy(() => import("./pages/admin/AdminSettings"));
const AdminCurriculumEngine = lazy(() => import("./pages/admin/AdminCurriculumEngine"));

// Professor pages
const ProfessorDashboard = lazy(() => import("./pages/professor/ProfessorDashboard"));
const ProfessorSubjects = lazy(() => import("./pages/professor/ProfessorSubjects"));
const ProfessorModules = lazy(() => import("./pages/professor/ProfessorModules"));
const ProfessorMaterials = lazy(() => import("./pages/professor/ProfessorMaterials"));
const ProfessorTests = lazy(() => import("./pages/professor/ProfessorTests"));
const ProfessorExams = lazy(() => import("./pages/professor/ProfessorExams"));
const ProfessorGrades = lazy(() => import("./pages/professor/ProfessorGrades"));
const ProfessorMonitor = lazy(() => import("./pages/professor/ProfessorMonitor"));
const ProfessorSelfAssessments = lazy(() => import("./pages/professor/ProfessorSelfAssessments"));
const ForumPage = lazy(() => import("./pages/shared/ForumPage"));

// Student pages
const StudentDashboard = lazy(() => import("./pages/student/StudentDashboard"));
const StudentSubjects = lazy(() => import("./pages/student/StudentSubjects"));
const StudentModules = lazy(() => import("./pages/student/StudentModules"));
const StudentClasses = lazy(() => import("./pages/student/StudentClasses"));
const StudentTests = lazy(() => import("./pages/student/StudentTests"));
const StudentExams = lazy(() => import("./pages/student/StudentExams"));
const StudentResults = lazy(() => import("./pages/student/StudentResults"));
const StudentHistory = lazy(() => import("./pages/student/StudentHistory"));
const StudentCourseEnrollment = lazy(() => import("./pages/student/StudentCourseEnrollment"));
const StudentSelfAssessments = lazy(() => import("./pages/student/StudentSelfAssessments"));
const StudentCalendar = lazy(() => import("./pages/student/StudentCalendar"));
const UpcomingClassesPage = lazy(() => import("./pages/student/UpcomingClassesPage"));
const ExamSession = lazy(() => import("./pages/student/ExamSession"));

// Shared routes
const ManageClassesPage = lazy(() => import("./pages/shared/ManageClassesPage"));
const AcademicCalendarPage = lazy(() => import("./pages/shared/AcademicCalendarPage"));
const NotificationsHistoryPage = lazy(() => import("./pages/shared/NotificationsHistoryPage"));
const ClassDetailRoutePage = lazy(() => import("./pages/shared/ClassDetailRoutePage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const RouteFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-background">
    <div className="h-10 w-10 rounded-lg gradient-accent animate-pulse" />
  </div>
);

const queryClient = new QueryClient();

function RoleRedirect() {
  const { user, roles, loading, isFaciallyVerified } = useAuth();
  if (loading) return <RouteFallback />;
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
          <Suspense fallback={<RouteFallback />}>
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
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
  </ThemeProvider>
);

export default App;