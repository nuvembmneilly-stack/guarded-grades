export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      activity_logs: {
        Row: {
          action: string
          created_at: string
          details: Json | null
          id: string
          ip_address: string | null
          user_id: string | null
        }
        Insert: {
          action: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          user_id?: string | null
        }
        Update: {
          action?: string
          created_at?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      course_enrollments: {
        Row: {
          course_id: string
          enrolled_at: string
          id: string
          student_id: string
        }
        Insert: {
          course_id: string
          enrolled_at?: string
          id?: string
          student_id: string
        }
        Update: {
          course_id?: string
          enrolled_at?: string
          id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_enrollments_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          code: string | null
          created_at: string
          created_by: string | null
          department_id: string | null
          description: string | null
          duration_years: number
          id: string
          institution_id: string | null
          name: string
          regime: string
          total_credits: number
        }
        Insert: {
          code?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          duration_years?: number
          id?: string
          institution_id?: string | null
          name: string
          regime?: string
          total_credits?: number
        }
        Update: {
          code?: string | null
          created_at?: string
          created_by?: string | null
          department_id?: string | null
          description?: string | null
          duration_years?: number
          id?: string
          institution_id?: string | null
          name?: string
          regime?: string
          total_credits?: number
        }
        Relationships: []
      }
      enrollments: {
        Row: {
          enrolled_at: string
          id: string
          student_id: string
          subject_id: string
        }
        Insert: {
          enrolled_at?: string
          id?: string
          student_id: string
          subject_id: string
        }
        Update: {
          enrolled_at?: string
          id?: string
          student_id?: string
          subject_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_photos: {
        Row: {
          captured_at: string
          id: string
          photo_path: string | null
          photo_url: string
          student_id: string
          test_id: string
        }
        Insert: {
          captured_at?: string
          id?: string
          photo_path?: string | null
          photo_url: string
          student_id: string
          test_id: string
        }
        Update: {
          captured_at?: string
          id?: string
          photo_path?: string | null
          photo_url?: string
          student_id?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_photos_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_results: {
        Row: {
          finished_at: string | null
          id: string
          max_score: number | null
          score: number | null
          started_at: string
          status: string
          student_id: string
          tab_switches: number
          test_id: string
        }
        Insert: {
          finished_at?: string | null
          id?: string
          max_score?: number | null
          score?: number | null
          started_at?: string
          status?: string
          student_id: string
          tab_switches?: number
          test_id: string
        }
        Update: {
          finished_at?: string | null
          id?: string
          max_score?: number | null
          score?: number | null
          started_at?: string
          status?: string
          student_id?: string
          tab_switches?: number
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_results_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_posts: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          subject_id: string
          title: string
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          subject_id: string
          title: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          subject_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_posts_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      forum_replies: {
        Row: {
          author_id: string
          content: string
          created_at: string
          id: string
          post_id: string
        }
        Insert: {
          author_id: string
          content: string
          created_at?: string
          id?: string
          post_id: string
        }
        Update: {
          author_id?: string
          content?: string
          created_at?: string
          id?: string
          post_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forum_replies_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "forum_posts"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          created_at: string
          file_type: string
          file_url: string
          id: string
          module_id: string
          title: string
          topic_id: string | null
          uploaded_by: string | null
        }
        Insert: {
          created_at?: string
          file_type?: string
          file_url: string
          id?: string
          module_id: string
          title: string
          topic_id?: string | null
          uploaded_by?: string | null
        }
        Update: {
          created_at?: string
          file_type?: string
          file_url?: string
          id?: string
          module_id?: string
          title?: string
          topic_id?: string | null
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materials_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "modules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      modules: {
        Row: {
          created_at: string
          description: string | null
          id: string
          order_index: number
          subject_id: string
          title: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          order_index?: number
          subject_id: string
          title: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          order_index?: number
          subject_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "modules_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          created_at: string
          id: string
          link: string | null
          message: string
          metadata: Json
          read: boolean
          read_at: string | null
          title: string
          type: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          link?: string | null
          message: string
          metadata?: Json
          read?: boolean
          read_at?: string | null
          title: string
          type?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link?: string | null
          message?: string
          metadata?: Json
          read?: boolean
          read_at?: string | null
          title?: string
          type?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          full_name: string
          id: string
          updated_at: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email: string
          full_name: string
          id: string
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          full_name?: string
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      question_options: {
        Row: {
          id: string
          is_correct: boolean
          option_text: string
          order_index: number
          question_id: string
        }
        Insert: {
          id?: string
          is_correct?: boolean
          option_text: string
          order_index?: number
          question_id: string
        }
        Update: {
          id?: string
          is_correct?: boolean
          option_text?: string
          order_index?: number
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          id: string
          order_index: number
          points: number
          question_text: string
          question_type: string
          test_id: string
        }
        Insert: {
          id?: string
          order_index?: number
          points?: number
          question_text: string
          question_type?: string
          test_id: string
        }
        Update: {
          id?: string
          order_index?: number
          points?: number
          question_text?: string
          question_type?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      self_assessment_attempts: {
        Row: {
          assessment_id: string
          completed_at: string
          id: string
          max_score: number | null
          score: number | null
          student_id: string
        }
        Insert: {
          assessment_id: string
          completed_at?: string
          id?: string
          max_score?: number | null
          score?: number | null
          student_id: string
        }
        Update: {
          assessment_id?: string
          completed_at?: string
          id?: string
          max_score?: number | null
          score?: number | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_assessment_attempts_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "self_assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      self_assessment_options: {
        Row: {
          id: string
          is_correct: boolean
          option_text: string
          order_index: number
          question_id: string
        }
        Insert: {
          id?: string
          is_correct?: boolean
          option_text: string
          order_index?: number
          question_id: string
        }
        Update: {
          id?: string
          is_correct?: boolean
          option_text?: string
          order_index?: number
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_assessment_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "self_assessment_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      self_assessment_questions: {
        Row: {
          assessment_id: string
          id: string
          order_index: number
          question_text: string
          question_type: string
        }
        Insert: {
          assessment_id: string
          id?: string
          order_index?: number
          question_text: string
          question_type?: string
        }
        Update: {
          assessment_id?: string
          id?: string
          order_index?: number
          question_text?: string
          question_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_assessment_questions_assessment_id_fkey"
            columns: ["assessment_id"]
            isOneToOne: false
            referencedRelation: "self_assessments"
            referencedColumns: ["id"]
          },
        ]
      }
      self_assessments: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          id: string
          max_attempts: number
          module_id: string
          title: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          max_attempts?: number
          module_id: string
          title: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          id?: string
          max_attempts?: number
          module_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "self_assessments_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "modules"
            referencedColumns: ["id"]
          },
        ]
      }
      student_answers: {
        Row: {
          answered_at: string
          id: string
          question_id: string
          selected_option_id: string | null
          student_id: string
          text_answer: string | null
        }
        Insert: {
          answered_at?: string
          id?: string
          question_id: string
          selected_option_id?: string | null
          student_id: string
          text_answer?: string | null
        }
        Update: {
          answered_at?: string
          id?: string
          question_id?: string
          selected_option_id?: string | null
          student_id?: string
          text_answer?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_answers_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_answers_selected_option_id_fkey"
            columns: ["selected_option_id"]
            isOneToOne: false
            referencedRelation: "question_options"
            referencedColumns: ["id"]
          },
        ]
      }
      subjects: {
        Row: {
          code: string | null
          course_id: string | null
          created_at: string
          credits: number
          description: string | null
          id: string
          name: string
          professor_id: string | null
          workload_hours: number
        }
        Insert: {
          code?: string | null
          course_id?: string | null
          created_at?: string
          credits?: number
          description?: string | null
          id?: string
          name: string
          professor_id?: string | null
          workload_hours?: number
        }
        Update: {
          code?: string | null
          course_id?: string | null
          created_at?: string
          credits?: number
          description?: string | null
          id?: string
          name?: string
          professor_id?: string | null
          workload_hours?: number
        }
        Relationships: [
          {
            foreignKeyName: "subjects_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      tests: {
        Row: {
          created_at: string
          created_by: string | null
          description: string | null
          duration_minutes: number
          end_date: string | null
          id: string
          is_secure: boolean
          max_tab_switches: number
          start_date: string | null
          subject_id: string
          test_type: string
          title: string
          webcam_interval_seconds: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          end_date?: string | null
          id?: string
          is_secure?: boolean
          max_tab_switches?: number
          start_date?: string | null
          subject_id: string
          test_type?: string
          title: string
          webcam_interval_seconds?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          description?: string | null
          duration_minutes?: number
          end_date?: string | null
          id?: string
          is_secure?: boolean
          max_tab_switches?: number
          start_date?: string | null
          subject_id?: string
          test_type?: string
          title?: string
          webcam_interval_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "tests_subject_id_fkey"
            columns: ["subject_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          created_at: string
          description: string | null
          id: string
          module_id: string
          order_index: number
          title: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          module_id: string
          order_index?: number
          title: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          module_id?: string
          order_index?: number
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "topics_module_id_fkey"
            columns: ["module_id"]
            isOneToOne: false
            referencedRelation: "modules"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          id: string
          full_name: string
          email: string
          avatar_url: string | null
          reference_photo_url: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          full_name: string
          email: string
          avatar_url?: string | null
          reference_photo_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          full_name?: string
          email?: string
          avatar_url?: string | null
          reference_photo_url?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      verificacoes_identidade: {
        Row: {
          id: string
          estudante_id: string
          data_verificacao: string
          resultado: "correspondencia" | "nao_correspondencia" | "inconclusivo"
          pontuacao_similaridade: number | null
          limiar_aplicado: number
          motivo: string | null
          estado_revisao: "pendente" | "revista" | "encerrada"
          revisto_por: string | null
          data_revisao: string | null
          notas_revisao: string | null
          foto_capturada_url: string | null
          foto_referencia_url: string | null
          suspeita: boolean
          nivel_alerta: "normal" | "atencao" | "critico"
          ip_address: string | null
          user_agent: string | null
          metadados: Json | null
          created_at: string
        }
        Insert: {
          id?: string
          estudante_id: string
          data_verificacao?: string
          resultado: "correspondencia" | "nao_correspondencia" | "inconclusivo"
          pontuacao_similaridade?: number | null
          limiar_aplicado?: number
          motivo?: string | null
          estado_revisao?: "pendente" | "revista" | "encerrada"
          revisto_por?: string | null
          data_revisao?: string | null
          notas_revisao?: string | null
          foto_capturada_url?: string | null
          foto_referencia_url?: string | null
          suspeita?: boolean
          nivel_alerta?: "normal" | "atencao" | "critico"
          ip_address?: string | null
          user_agent?: string | null
          metadados?: Json | null
          created_at?: string
        }
        Update: {
          id?: string
          estudante_id?: string
          data_verificacao?: string
          resultado?: "correspondencia" | "nao_correspondencia" | "inconclusivo"
          pontuacao_similaridade?: number | null
          limiar_aplicado?: number
          motivo?: string | null
          estado_revisao?: "pendente" | "revista" | "encerrada"
          revisto_por?: string | null
          data_revisao?: string | null
          notas_revisao?: string | null
          foto_capturada_url?: string | null
          foto_referencia_url?: string | null
          suspeita?: boolean
          nivel_alerta?: "normal" | "atencao" | "critico"
          ip_address?: string | null
          user_agent?: string | null
          metadados?: Json | null
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "verificacoes_identidade_estudante_id_fkey"
            columns: ["estudante_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      institutions: {
        Row: {
          id: string
          name: string
          code: string
          active: boolean
          created_at: string
        }
        Insert: {
          id?: string
          name: string
          code: string
          active?: boolean
          created_at?: string
        }
        Update: {
          id?: string
          name?: string
          code?: string
          active?: boolean
          created_at?: string
        }
        Relationships: []
      }
      departments: {
        Row: {
          id: string
          institution_id: string | null
          name: string
          code: string | null
          description: string | null
          created_at: string
        }
        Insert: {
          id?: string
          institution_id?: string | null
          name: string
          code?: string | null
          description?: string | null
          created_at?: string
        }
        Update: {
          id?: string
          institution_id?: string | null
          name?: string
          code?: string | null
          description?: string | null
          created_at?: string
        }
        Relationships: []
      }
      academic_periods: {
        Row: {
          id: string
          institution_id: string | null
          name: string
          code: string
          regime: string
          start_date: string | null
          end_date: string | null
          status: string
          created_at: string
        }
        Insert: {
          id?: string
          institution_id?: string | null
          name: string
          code: string
          regime?: string
          start_date?: string | null
          end_date?: string | null
          status?: string
          created_at?: string
        }
        Update: {
          id?: string
          institution_id?: string | null
          name?: string
          code?: string
          regime?: string
          start_date?: string | null
          end_date?: string | null
          status?: string
          created_at?: string
        }
        Relationships: []
      }
      curriculum_plans: {
        Row: {
          id: string
          course_id: string
          version: string
          name: string
          regime: string
          total_years: number
          is_active: boolean
          effective_from: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          course_id: string
          version?: string
          name: string
          regime?: string
          total_years?: number
          is_active?: boolean
          effective_from?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          course_id: string
          version?: string
          name?: string
          regime?: string
          total_years?: number
          is_active?: boolean
          effective_from?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      curriculum_subjects: {
        Row: {
          id: string
          curriculum_plan_id: string
          subject_id: string
          curricular_year: number
          semester: number
          is_mandatory: boolean
          credits: number
          order_index: number
          created_at: string
        }
        Insert: {
          id?: string
          curriculum_plan_id: string
          subject_id: string
          curricular_year: number
          semester?: number
          is_mandatory?: boolean
          credits?: number
          order_index?: number
          created_at?: string
        }
        Update: {
          id?: string
          curriculum_plan_id?: string
          subject_id?: string
          curricular_year?: number
          semester?: number
          is_mandatory?: boolean
          credits?: number
          order_index?: number
          created_at?: string
        }
        Relationships: []
      }
      subject_prerequisites: {
        Row: {
          id: string
          curriculum_plan_id: string
          subject_id: string
          prerequisite_subject_id: string
          requirement_type: string
          created_at: string
        }
        Insert: {
          id?: string
          curriculum_plan_id: string
          subject_id: string
          prerequisite_subject_id: string
          requirement_type?: string
          created_at?: string
        }
        Update: {
          id?: string
          curriculum_plan_id?: string
          subject_id?: string
          prerequisite_subject_id?: string
          requirement_type?: string
          created_at?: string
        }
        Relationships: []
      }
      academic_rules: {
        Row: {
          id: string
          institution_id: string | null
          course_id: string | null
          name: string
          max_carryover_subjects: number
          min_passing_grade: number
          min_progression_average: number
          min_yearly_approval_rate: number
          allow_carryover: boolean
          block_next_year_if_mandatory_failed: boolean
          enforce_prerequisites: boolean
          max_retake_attempts: number
          require_all_mandatory_for_graduation: boolean
          min_graduation_average: number
          auto_enroll_carryovers: boolean
          is_active: boolean
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          institution_id?: string | null
          course_id?: string | null
          name?: string
          max_carryover_subjects?: number
          min_passing_grade?: number
          min_progression_average?: number
          min_yearly_approval_rate?: number
          allow_carryover?: boolean
          block_next_year_if_mandatory_failed?: boolean
          enforce_prerequisites?: boolean
          max_retake_attempts?: number
          require_all_mandatory_for_graduation?: boolean
          min_graduation_average?: number
          auto_enroll_carryovers?: boolean
          is_active?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          institution_id?: string | null
          course_id?: string | null
          name?: string
          max_carryover_subjects?: number
          min_passing_grade?: number
          min_progression_average?: number
          min_yearly_approval_rate?: number
          allow_carryover?: boolean
          block_next_year_if_mandatory_failed?: boolean
          enforce_prerequisites?: boolean
          max_retake_attempts?: number
          require_all_mandatory_for_graduation?: boolean
          min_graduation_average?: number
          auto_enroll_carryovers?: boolean
          is_active?: boolean
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      student_course_matriculations: {
        Row: {
          id: string
          student_id: string
          course_id: string
          curriculum_plan_id: string | null
          academic_period_id: string | null
          current_year: number
          status: string
          enrolled_at: string
          completed_at: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          student_id: string
          course_id: string
          curriculum_plan_id?: string | null
          academic_period_id?: string | null
          current_year?: number
          status?: string
          enrolled_at?: string
          completed_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          course_id?: string
          curriculum_plan_id?: string | null
          academic_period_id?: string | null
          current_year?: number
          status?: string
          enrolled_at?: string
          completed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      student_subject_records: {
        Row: {
          id: string
          matriculation_id: string
          student_id: string
          course_id: string
          subject_id: string
          curriculum_plan_id: string | null
          academic_period_id: string | null
          period_label: string
          curricular_year: number
          enrollment_type: string
          status: string
          attempt_number: number
          final_grade: number | null
          frequency_score: number | null
          exam_score: number | null
          retake_score: number | null
          is_mandatory: boolean
          credits: number
          enrolled_at: string
          completed_at: string | null
          updated_at: string
        }
        Insert: {
          id?: string
          matriculation_id: string
          student_id: string
          course_id: string
          subject_id: string
          curriculum_plan_id?: string | null
          academic_period_id?: string | null
          period_label?: string
          curricular_year?: number
          enrollment_type?: string
          status?: string
          attempt_number?: number
          final_grade?: number | null
          frequency_score?: number | null
          exam_score?: number | null
          retake_score?: number | null
          is_mandatory?: boolean
          credits?: number
          enrolled_at?: string
          completed_at?: string | null
          updated_at?: string
        }
        Update: {
          id?: string
          matriculation_id?: string
          student_id?: string
          course_id?: string
          subject_id?: string
          curriculum_plan_id?: string | null
          academic_period_id?: string | null
          period_label?: string
          curricular_year?: number
          enrollment_type?: string
          status?: string
          attempt_number?: number
          final_grade?: number | null
          frequency_score?: number | null
          exam_score?: number | null
          retake_score?: number | null
          is_mandatory?: boolean
          credits?: number
          enrolled_at?: string
          completed_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      academic_progressions: {
        Row: {
          id: string
          matriculation_id: string
          student_id: string
          course_id: string
          from_year: number
          to_year: number
          academic_period_from: string | null
          academic_period_to: string | null
          decision: string
          average_grade: number
          approved_subjects_count: number
          failed_subjects_count: number
          carryover_subject_ids: Json
          rule_snapshot: Json
          reasons: Json
          processed_by: string | null
          processed_at: string
        }
        Insert: {
          id?: string
          matriculation_id: string
          student_id: string
          course_id: string
          from_year: number
          to_year: number
          academic_period_from?: string | null
          academic_period_to?: string | null
          decision: string
          average_grade?: number
          approved_subjects_count?: number
          failed_subjects_count?: number
          carryover_subject_ids?: Json
          rule_snapshot?: Json
          reasons?: Json
          processed_by?: string | null
          processed_at?: string
        }
        Update: {
          id?: string
          matriculation_id?: string
          student_id?: string
          course_id?: string
          from_year?: number
          to_year?: number
          academic_period_from?: string | null
          academic_period_to?: string | null
          decision?: string
          average_grade?: number
          approved_subjects_count?: number
          failed_subjects_count?: number
          carryover_subject_ids?: Json
          rule_snapshot?: Json
          reasons?: Json
          processed_by?: string | null
          processed_at?: string
        }
        Relationships: []
      }
      grades: {
        Row: {
          id: string
          student_id: string
          subject_id: string
          test1_score: number
          test2_score: number
          fieldwork_score: number
          frequency_score: number
          exam_score: number
          retake_score: number
          final_score: number
          status: string
          updated_at: string
        }
        Insert: {
          id?: string
          student_id: string
          subject_id: string
          test1_score?: number
          test2_score?: number
          fieldwork_score?: number
          frequency_score?: number
          exam_score?: number
          retake_score?: number
          final_score?: number
          status?: string
          updated_at?: string
        }
        Update: {
          id?: string
          student_id?: string
          subject_id?: string
          test1_score?: number
          test2_score?: number
          fieldwork_score?: number
          frequency_score?: number
          exam_score?: number
          retake_score?: number
          final_score?: number
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      class_sessions: {
        Row: {
          id: string
          title: string
          description: string | null
          course_id: string
          subject_id: string
          professor_id: string
          starts_at: string
          ends_at: string
          duration_minutes: number
          class_type: "online" | "presencial" | "gravada"
          meeting_url: string | null
          location: string | null
          status: "agendada" | "em_andamento" | "concluida" | "cancelada"
          cancelled_at: string | null
          cancel_reason: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          title: string
          description?: string | null
          course_id: string
          subject_id: string
          professor_id: string
          starts_at: string
          ends_at: string
          class_type: "online" | "presencial" | "gravada"
          meeting_url?: string | null
          location?: string | null
          status?: "agendada" | "em_andamento" | "concluida" | "cancelada"
          cancelled_at?: string | null
          cancel_reason?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          title?: string
          description?: string | null
          course_id?: string
          subject_id?: string
          professor_id?: string
          starts_at?: string
          ends_at?: string
          class_type?: "online" | "presencial" | "gravada"
          meeting_url?: string | null
          location?: string | null
          status?: "agendada" | "em_andamento" | "concluida" | "cancelada"
          cancelled_at?: string | null
          cancel_reason?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      class_reminders: {
        Row: {
          id: string
          class_session_id: string
          reminder_type: "24h" | "1h" | "15m" | "start"
          scheduled_for: string
          status: "pending" | "processing" | "sent" | "cancelled" | "failed"
          sent_at: string | null
          attempts: number
          last_error: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          class_session_id: string
          reminder_type: "24h" | "1h" | "15m" | "start"
          scheduled_for: string
          status?: "pending" | "processing" | "sent" | "cancelled" | "failed"
          sent_at?: string | null
          attempts?: number
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          class_session_id?: string
          reminder_type?: "24h" | "1h" | "15m" | "start"
          scheduled_for?: string
          status?: "pending" | "processing" | "sent" | "cancelled" | "failed"
          sent_at?: string | null
          attempts?: number
          last_error?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      class_reminder_deliveries: {
        Row: {
          reminder_id: string
          user_id: string
          notification_id: string | null
          delivered_at: string
        }
        Insert: {
          reminder_id: string
          user_id: string
          notification_id?: string | null
          delivered_at?: string
        }
        Update: {
          reminder_id?: string
          user_id?: string
          notification_id?: string | null
          delivered_at?: string
        }
        Relationships: []
      }
      push_subscriptions: {
        Row: {
          id: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          user_agent: string | null
          enabled: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          endpoint: string
          p256dh: string
          auth: string
          user_agent?: string | null
          enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          endpoint?: string
          p256dh?: string
          auth?: string
          user_agent?: string | null
          enabled?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "professor" | "student"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
  | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
    DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
  : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
    DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
  ? R
  : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
    DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] &
    DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
  ? R
  : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
  | keyof DefaultSchema["Tables"]
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
  : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Insert: infer I
  }
  ? I
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Insert: infer I
  }
  ? I
  : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
  | keyof DefaultSchema["Tables"]
  | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
  : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
    Update: infer U
  }
  ? U
  : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
    Update: infer U
  }
  ? U
  : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
  | keyof DefaultSchema["Enums"]
  | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
  : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
  | keyof DefaultSchema["CompositeTypes"]
  | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
  ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
  : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "professor", "student"],
    },
  },
} as const
