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
    PostgrestVersion: '17.1'
  }
  public: {
    Tables: {
      achievement_awards: {
        Row: {
          edition_id: string
          serial: number
          owner_id: string | null
          awarded_at: string
          celebrated_at: string | null
          displayed: boolean
        }
        Insert: never
        Update: never
        Relationships: []
      }
      app_releases: {
        Row: { version: string; sha: string; title: string; summary: string; notes: Json; beta: boolean; published_at: string }
        Insert: { version: string; sha: string; title: string; summary: string; notes: Json; beta?: boolean; published_at?: string }
        Update: never
        Relationships: []
      }
      app_release_reads: {
        Row: { owner_id: string; version: string }
        Insert: { owner_id?: string; version: string }
        Update: never
        Relationships: [{ foreignKeyName: 'app_release_reads_version_fkey'; columns: ['version']; isOneToOne: false; referencedRelation: 'app_releases'; referencedColumns: ['version'] }]
      }
      academic_groups: {
        Row: {
          code: string
          id: string
        }
        Insert: {
          code: string
          id?: string
        }
        Update: {
          code?: string
          id?: string
        }
        Relationships: []
      }
      academic_subgroups: {
        Row: {
          code: string
          group_id: string
          id: string
        }
        Insert: {
          code: string
          group_id: string
          id?: string
        }
        Update: {
          code?: string
          group_id?: string
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'academic_subgroups_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
        ]
      }
      buildings: {
        Row: {
          address: string
          code: string
          id: string
          latitude: number | null
          longitude: number | null
          name: string
        }
        Insert: {
          address: string
          code: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
        }
        Update: {
          address?: string
          code?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          assistant_metadata: Json | null
          chat_id: string
          content: string
          attempt_id: string | null
          generation_started_at: string | null
          reply_to: string | null
          status: string
          created_at: string
          id: string
          role: Database['public']['Enums']['chat_message_role']
        }
        Insert: {
          attempt_id?: string | null
          generation_started_at?: string | null
          reply_to?: string | null
          status?: string
          chat_id: string
          content: string
          created_at?: string
          id?: string
          role?: Database['public']['Enums']['chat_message_role']
        }
        Update: {
          attempt_id?: string | null
          generation_started_at?: string | null
          reply_to?: string | null
          status?: string
          chat_id?: string
          content?: string
          created_at?: string
          id?: string
          role?: Database['public']['Enums']['chat_message_role']
        }
        Relationships: [
          {
            foreignKeyName: 'chat_messages_reply_to_fkey'
            columns: ['reply_to']
            isOneToOne: true
            referencedRelation: 'chat_messages'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'chat_messages_chat_id_fkey'
            columns: ['chat_id']
            isOneToOne: false
            referencedRelation: 'chats'
            referencedColumns: ['id']
          },
        ]
      }
      chats: {
        Row: {
          created_at: string
          id: string
          owner_id: string
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          owner_id?: string
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      data_sources: {
        Row: {
          code: string
          id: string
          is_demo: boolean
          name: string
          source_type: Database['public']['Enums']['schedule_source_type']
          source_url: string | null
        }
        Insert: {
          code: string
          id?: string
          is_demo?: boolean
          name: string
          source_type: Database['public']['Enums']['schedule_source_type']
          source_url?: string | null
        }
        Update: {
          code?: string
          id?: string
          is_demo?: boolean
          name?: string
          source_type?: Database['public']['Enums']['schedule_source_type']
          source_url?: string | null
        }
        Relationships: []
      }
      document_categories: {
        Row: {
          id: string
          name: string
          slug: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
        }
        Update: {
          id?: string
          name?: string
          slug?: string
        }
        Relationships: []
      }
      documents: {
        Row: {
          category_id: string
          content: string
          id: string
          knowledge_alternatives: string[] | null
          knowledge_answer: Json | null
          knowledge_fingerprint: string | null
          knowledge_is_demo: boolean
          knowledge_keywords: string[] | null
          knowledge_question: string | null
          knowledge_review_note: string | null
          knowledge_review_status: string | null
          knowledge_source_id: string | null
          knowledge_source_section: string | null
          knowledge_updated_on: string | null
          knowledge_verified_on: string | null
          published_at: string | null
          slug: string
          source_url: string | null
          title: string
          updated_at: string
        }
        Insert: {
          category_id: string
          content: string
          id?: string
          knowledge_alternatives?: string[] | null
          knowledge_answer?: Json | null
          knowledge_fingerprint?: string | null
          knowledge_is_demo?: boolean
          knowledge_keywords?: string[] | null
          knowledge_question?: string | null
          knowledge_review_note?: string | null
          knowledge_review_status?: string | null
          knowledge_source_id?: string | null
          knowledge_source_section?: string | null
          knowledge_updated_on?: string | null
          knowledge_verified_on?: string | null
          published_at?: string | null
          slug: string
          source_url?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          category_id?: string
          content?: string
          id?: string
          knowledge_alternatives?: string[] | null
          knowledge_answer?: Json | null
          knowledge_fingerprint?: string | null
          knowledge_is_demo?: boolean
          knowledge_keywords?: string[] | null
          knowledge_question?: string | null
          knowledge_review_note?: string | null
          knowledge_review_status?: string | null
          knowledge_source_id?: string | null
          knowledge_source_section?: string | null
          knowledge_updated_on?: string | null
          knowledge_verified_on?: string | null
          published_at?: string | null
          slug?: string
          source_url?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'documents_category_id_fkey'
            columns: ['category_id']
            isOneToOne: false
            referencedRelation: 'document_categories'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'documents_knowledge_source_fkey'
            columns: ['knowledge_source_id', 'source_url']
            isOneToOne: false
            referencedRelation: 'knowledge_documents'
            referencedColumns: ['source_id', 'source_url']
          },
          {
            foreignKeyName: 'documents_knowledge_source_fkey'
            columns: ['knowledge_source_id', 'source_url']
            isOneToOne: false
            referencedRelation: 'knowledge_sources'
            referencedColumns: ['id', 'url']
          },
        ]
      }
      knowledge_sources: {
        Row: {
          availability: string
          checked_on: string
          id: string
          publisher: string
          purpose: string
          reuse_policy: string
          title: string
          url: string
        }
        Insert: {
          availability: string
          checked_on: string
          id: string
          publisher: string
          purpose: string
          reuse_policy: string
          title: string
          url: string
        }
        Update: {
          availability?: string
          checked_on?: string
          id?: string
          publisher?: string
          purpose?: string
          reuse_policy?: string
          title?: string
          url?: string
        }
        Relationships: []
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          dedupe_key: string | null
          dismissed_at: string | null
          id: string
          owner_id: string
          read_at: string | null
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          dedupe_key?: string | null
          dismissed_at?: string | null
          id?: string
          owner_id: string
          read_at?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          dedupe_key?: string | null
          dismissed_at?: string | null
          id?: string
          owner_id?: string
          read_at?: string | null
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          avatar_path: string | null
          created_at: string
          display_name: string | null
          group_id: string | null
          id: string
          subgroup_id: string | null
          updated_at: string
        }
        Insert: {
          avatar_path?: string | null
          created_at?: string
          display_name?: string | null
          group_id?: string | null
          id: string
          subgroup_id?: string | null
          updated_at?: string
        }
        Update: {
          avatar_path?: string | null
          created_at?: string
          display_name?: string | null
          group_id?: string | null
          id?: string
          subgroup_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'profiles_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'profiles_subgroup_id_group_id_fkey'
            columns: ['subgroup_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'academic_subgroups'
            referencedColumns: ['id', 'group_id']
          },
        ]
      }
      rooms: {
        Row: {
          building_id: string
          code: string
          floor: number | null
          id: string
        }
        Insert: {
          building_id: string
          code: string
          floor?: number | null
          id?: string
        }
        Update: {
          building_id?: string
          code?: string
          floor?: number | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'rooms_building_id_fkey'
            columns: ['building_id']
            isOneToOne: false
            referencedRelation: 'buildings'
            referencedColumns: ['id']
          },
        ]
      }
      schedule_lesson_changes: {
        Row: {
          changed_at: string
          data_source_id: string
          group_id: string
          id: string
          kind: Database['public']['Enums']['lesson_change_kind']
          lesson_id: string
          new_values: Json
          previous_values: Json
          sync_log_id: string
        }
        Insert: {
          changed_at?: string
          data_source_id: string
          group_id: string
          id?: string
          kind: Database['public']['Enums']['lesson_change_kind']
          lesson_id: string
          new_values: Json
          previous_values: Json
          sync_log_id: string
        }
        Update: {
          changed_at?: string
          data_source_id?: string
          group_id?: string
          id?: string
          kind?: Database['public']['Enums']['lesson_change_kind']
          lesson_id?: string
          new_values?: Json
          previous_values?: Json
          sync_log_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lesson_changes_lesson_id_data_source_id_group_id_fkey'
            columns: ['lesson_id', 'data_source_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'schedule_lessons'
            referencedColumns: ['id', 'data_source_id', 'group_id']
          },
          {
            foreignKeyName: 'schedule_lesson_changes_sync_log_id_data_source_id_group_i_fkey'
            columns: ['sync_log_id', 'data_source_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'sync_logs'
            referencedColumns: ['id', 'data_source_id', 'group_id']
          },
        ]
      }
      schedule_lesson_rooms: {
        Row: {
          kind: string
          label: string
          lesson_id: string
          position: number
          room_id: string | null
        }
        Insert: {
          kind: string
          label: string
          lesson_id: string
          position: number
          room_id?: string | null
        }
        Update: {
          kind?: string
          label?: string
          lesson_id?: string
          position?: number
          room_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lesson_rooms_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'demo_schedule'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lesson_rooms_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'official_schedule'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lesson_rooms_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'schedule_calendar'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lesson_rooms_lesson_id_fkey'
            columns: ['lesson_id']
            isOneToOne: false
            referencedRelation: 'schedule_lessons'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lesson_rooms_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
        ]
      }
      schedule_lesson_subgroups: {
        Row: {
          audience: Database['public']['Enums']['lesson_audience']
          group_id: string
          lesson_id: string
          subgroup_id: string
        }
        Insert: {
          audience?: Database['public']['Enums']['lesson_audience']
          group_id: string
          lesson_id: string
          subgroup_id: string
        }
        Update: {
          audience?: Database['public']['Enums']['lesson_audience']
          group_id?: string
          lesson_id?: string
          subgroup_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lesson_subgroups_lesson_id_group_id_audience_fkey'
            columns: ['lesson_id', 'group_id', 'audience']
            isOneToOne: false
            referencedRelation: 'demo_schedule'
            referencedColumns: ['id', 'group_id', 'audience']
          },
          {
            foreignKeyName: 'schedule_lesson_subgroups_lesson_id_group_id_audience_fkey'
            columns: ['lesson_id', 'group_id', 'audience']
            isOneToOne: false
            referencedRelation: 'official_schedule'
            referencedColumns: ['id', 'group_id', 'audience']
          },
          {
            foreignKeyName: 'schedule_lesson_subgroups_lesson_id_group_id_audience_fkey'
            columns: ['lesson_id', 'group_id', 'audience']
            isOneToOne: false
            referencedRelation: 'schedule_calendar'
            referencedColumns: ['id', 'group_id', 'audience']
          },
          {
            foreignKeyName: 'schedule_lesson_subgroups_lesson_id_group_id_audience_fkey'
            columns: ['lesson_id', 'group_id', 'audience']
            isOneToOne: false
            referencedRelation: 'schedule_lessons'
            referencedColumns: ['id', 'group_id', 'audience']
          },
          {
            foreignKeyName: 'schedule_lesson_subgroups_subgroup_id_group_id_fkey'
            columns: ['subgroup_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'academic_subgroups'
            referencedColumns: ['id', 'group_id']
          },
        ]
      }
      schedule_lesson_teachers: {
        Row: {
          data_source_id: string
          group_id: string
          lesson_id: string
          teacher_id: string
        }
        Insert: {
          data_source_id: string
          group_id: string
          lesson_id: string
          teacher_id: string
        }
        Update: {
          data_source_id?: string
          group_id?: string
          lesson_id?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lesson_teachers_lesson_id_data_source_id_group_id_fkey'
            columns: ['lesson_id', 'data_source_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'schedule_lessons'
            referencedColumns: ['id', 'data_source_id', 'group_id']
          },
          {
            foreignKeyName: 'schedule_lesson_teachers_teacher_id_data_source_id_fkey'
            columns: ['teacher_id', 'data_source_id']
            isOneToOne: false
            referencedRelation: 'teachers'
            referencedColumns: ['id', 'data_source_id']
          },
        ]
      }
      schedule_lessons: {
        Row: {
          audience: Database['public']['Enums']['lesson_audience']
          data_source_id: string
          ends_at: string
          external_id: string | null
          external_id_scope: string | null
          group_id: string
          id: string
          lesson_type: string | null
          location_label: string | null
          published_at: string | null
          room_id: string | null
          source_fingerprint: string | null
          source_url: string | null
          starts_at: string
          status: Database['public']['Enums']['lesson_status']
          subject_id: string
          synced_at: string | null
          teacher_name: string | null
          updated_at: string
        }
        Insert: {
          audience?: Database['public']['Enums']['lesson_audience']
          data_source_id: string
          ends_at: string
          external_id?: string | null
          external_id_scope?: string | null
          group_id: string
          id?: string
          lesson_type?: string | null
          location_label?: string | null
          published_at?: string | null
          room_id?: string | null
          source_fingerprint?: string | null
          source_url?: string | null
          starts_at: string
          status?: Database['public']['Enums']['lesson_status']
          subject_id: string
          synced_at?: string | null
          teacher_name?: string | null
          updated_at?: string
        }
        Update: {
          audience?: Database['public']['Enums']['lesson_audience']
          data_source_id?: string
          ends_at?: string
          external_id?: string | null
          external_id_scope?: string | null
          group_id?: string
          id?: string
          lesson_type?: string | null
          location_label?: string | null
          published_at?: string | null
          room_id?: string | null
          source_fingerprint?: string | null
          source_url?: string | null
          starts_at?: string
          status?: Database['public']['Enums']['lesson_status']
          subject_id?: string
          synced_at?: string | null
          teacher_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lessons_data_source_id_fkey'
            columns: ['data_source_id']
            isOneToOne: false
            referencedRelation: 'data_sources'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
      schedule_scope_lessons: {
        Row: {
          data_source_id: string
          group_id: string
          lesson_id: string
          payload: Json
          scope_id: string
        }
        Insert: {
          data_source_id: string
          group_id: string
          lesson_id: string
          payload: Json
          scope_id: string
        }
        Update: {
          data_source_id?: string
          group_id?: string
          lesson_id?: string
          payload?: Json
          scope_id?: string
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_scope_lessons_lesson_id_data_source_id_group_id_fkey'
            columns: ['lesson_id', 'data_source_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'schedule_lessons'
            referencedColumns: ['id', 'data_source_id', 'group_id']
          },
          {
            foreignKeyName: 'schedule_scope_lessons_scope_id_data_source_id_group_id_fkey'
            columns: ['scope_id', 'data_source_id', 'group_id']
            isOneToOne: false
            referencedRelation: 'schedule_sync_scopes'
            referencedColumns: ['id', 'data_source_id', 'group_id']
          },
        ]
      }
      schedule_sync_scopes: {
        Row: {
          bell_profile: number
          data_source_id: string
          grid_shape: string
          group_id: string
          id: string
          last_changed_at: string
          last_started_at: string
          last_synced_at: string
          mode: string
          occurrence_count: number
          period_end: string
          period_start: string
        }
        Insert: {
          bell_profile: number
          data_source_id: string
          grid_shape: string
          group_id: string
          id?: string
          last_changed_at: string
          last_started_at: string
          last_synced_at: string
          mode: string
          occurrence_count: number
          period_end: string
          period_start: string
        }
        Update: {
          bell_profile?: number
          data_source_id?: string
          grid_shape?: string
          group_id?: string
          id?: string
          last_changed_at?: string
          last_started_at?: string
          last_synced_at?: string
          mode?: string
          occurrence_count?: number
          period_end?: string
          period_start?: string
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_sync_scopes_data_source_id_fkey'
            columns: ['data_source_id']
            isOneToOne: false
            referencedRelation: 'data_sources'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_sync_scopes_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
        ]
      }
      subjects: {
        Row: {
          id: string
          name: string
        }
        Insert: {
          id?: string
          name: string
        }
        Update: {
          id?: string
          name?: string
        }
        Relationships: []
      }
      sync_logs: {
        Row: {
          data_source_id: string
          error_code: string | null
          finished_at: string
          group_id: string
          id: string
          inserted_count: number
          outcome: Database['public']['Enums']['sync_outcome']
          period_end: string
          period_start: string
          received_count: number
          scope_key: string
          started_at: string
          updated_count: number
        }
        Insert: {
          data_source_id: string
          error_code?: string | null
          finished_at: string
          group_id: string
          id?: string
          inserted_count?: number
          outcome: Database['public']['Enums']['sync_outcome']
          period_end: string
          period_start: string
          received_count?: number
          scope_key: string
          started_at: string
          updated_count?: number
        }
        Update: {
          data_source_id?: string
          error_code?: string | null
          finished_at?: string
          group_id?: string
          id?: string
          inserted_count?: number
          outcome?: Database['public']['Enums']['sync_outcome']
          period_end?: string
          period_start?: string
          received_count?: number
          scope_key?: string
          started_at?: string
          updated_count?: number
        }
        Relationships: [
          {
            foreignKeyName: 'sync_logs_data_source_id_fkey'
            columns: ['data_source_id']
            isOneToOne: false
            referencedRelation: 'data_sources'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'sync_logs_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
        ]
      }
      tasks: {
        Row: {
          created_at: string
          description: string | null
          due_at: string | null
          id: string
          owner_id: string
          priority: string
          status: Database['public']['Enums']['task_status']
          title: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          due_at?: string | null
          id?: string
          owner_id?: string
          priority?: string
          status?: Database['public']['Enums']['task_status']
          title: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          due_at?: string | null
          id?: string
          owner_id?: string
          priority?: string
          status?: Database['public']['Enums']['task_status']
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      teachers: {
        Row: {
          data_source_id: string
          external_id: string
          id: string
          name: string
        }
        Insert: {
          data_source_id: string
          external_id: string
          id?: string
          name: string
        }
        Update: {
          data_source_id?: string
          external_id?: string
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: 'teachers_data_source_id_fkey'
            columns: ['data_source_id']
            isOneToOne: false
            referencedRelation: 'data_sources'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      demo_schedule: {
        Row: {
          audience: Database['public']['Enums']['lesson_audience'] | null
          ends_at: string | null
          group_id: string | null
          id: string | null
          is_demo: boolean | null
          location_label: string | null
          room_id: string | null
          source_type:
            Database['public']['Enums']['schedule_source_type'] | null
          source_url: string | null
          starts_at: string | null
          status: Database['public']['Enums']['lesson_status'] | null
          subject_id: string | null
          synced_at: string | null
          teacher_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lessons_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
      knowledge_documents: {
        Row: {
          alternative_questions: string[] | null
          answer: Json | null
          category: string | null
          id: string | null
          keywords: string[] | null
          published_at: string | null
          question: string | null
          search_text: string | null
          source_id: string | null
          source_publisher: string | null
          source_section: string | null
          source_title: string | null
          source_updated_on: string | null
          source_url: string | null
          title: string | null
          verified_on: string | null
        }
        Relationships: []
      }
      official_schedule: {
        Row: {
          audience: Database['public']['Enums']['lesson_audience'] | null
          ends_at: string | null
          group_id: string | null
          id: string | null
          is_demo: boolean | null
          location_label: string | null
          room_id: string | null
          source_type:
            Database['public']['Enums']['schedule_source_type'] | null
          source_url: string | null
          starts_at: string | null
          status: Database['public']['Enums']['lesson_status'] | null
          subject_id: string | null
          synced_at: string | null
          teacher_name: string | null
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lessons_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
      schedule_calendar: {
        Row: {
          source_periods?: Json | null
          audience: Database['public']['Enums']['lesson_audience'] | null
          ends_at: string | null
          group_id: string | null
          id: string | null
          in_session: boolean | null
          lesson_type: string | null
          location_label: string | null
          locations: Json | null
          room_id: string | null
          source_url: string | null
          starts_at: string | null
          status: Database['public']['Enums']['lesson_status'] | null
          subgroup_ids: string[] | null
          subject_id: string | null
          subject_name: string | null
          synced_at: string | null
          teacher_name: string | null
          teachers: Json | null
        }
        Relationships: [
          {
            foreignKeyName: 'schedule_lessons_group_id_fkey'
            columns: ['group_id']
            isOneToOne: false
            referencedRelation: 'academic_groups'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_room_id_fkey'
            columns: ['room_id']
            isOneToOne: false
            referencedRelation: 'rooms'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'schedule_lessons_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Functions: {
      initialize_guest_demo: { Args: never; Returns: Json }
      request_is_guest: { Args: never; Returns: boolean }
      enforce_guest_api_boundary: { Args: never; Returns: undefined }
      select_profile_badge: { Args: { p_edition: string | null }; Returns: boolean }
      acknowledge_poly_pioneer: { Args: never; Returns: boolean }
      get_pioneer_stats: { Args: never; Returns: Json }
      get_admin_dashboard: {
        Args: { p_query: string; p_role: string; p_page: number }
        Returns: Json
      }
      get_curator_groups: { Args: never; Returns: { id: string; code: string }[] }
      get_curator_group_day: { Args: { p_group: string; p_day: string }; Returns: Json }
      save_push_device: {
        Args: { p_owner: string; p_endpoint: string; p_p256dh: string; p_auth_secret: string; p_topics: string[] }
        Returns: undefined
      }
      get_push_topics: { Args: { p_endpoint: string }; Returns: string[] | null }
      remove_push_device: { Args: { p_owner: string; p_endpoint: string }; Returns: undefined }
      set_curator_assignment: { Args: { p_request: string; p_curator: string; p_group: string; p_assigned: boolean }; Returns: undefined }
      get_admin_curator_assignments: { Args: { p_curator: string }; Returns: { id: string; code: string }[] }
      get_admin_assignment_log: { Args: never; Returns: { id: string; curator: string | null; group_code: string | null; assigned: boolean; happened_at: string }[] }
      record_product_activity: { Args: { p_surface: string }; Returns: undefined }
      get_admin_product_metrics: { Args: never; Returns: Json }
      submit_product_feedback: { Args: { p_request: string; p_category: string; p_rating: number | null; p_comment: string | null }; Returns: undefined }
      get_admin_feedback: { Args: never; Returns: Json }
      review_product_feedback: { Args: { p_id: string }; Returns: undefined }
      get_group_drafts: { Args: { p_group: string }; Returns: { id: string; kind: 'announcement' | 'event'; title: string; body: string; starts_at: string | null; revision: number }[] }
      save_group_draft: { Args: { p_group: string; p_id: string; p_revision: number; p_kind: string; p_title: string; p_body: string; p_starts_at: string | null }; Returns: undefined }
      get_admin_operations: { Args: never; Returns: Json }
      get_admin_knowledge_draft: { Args: { p_slug: string }; Returns: Json }
      save_admin_knowledge_draft: { Args: { p_slug: string; p_base: string; p_revision: number; p_title: string; p_summary: string; p_review_note: string }; Returns: number }
      refresh_student_notifications: { Args: never; Returns: number }
    }
    Enums: {
      chat_message_role: 'user' | 'assistant'
      lesson_audience: 'group' | 'subgroups' | 'unknown'
      lesson_change_kind:
        'changed' | 'rescheduled' | 'cancelled' | 'source_missing' | 'restored'
      lesson_status: 'scheduled' | 'cancelled' | 'withdrawn'
      schedule_source_type: 'university_schedule' | 'demo_seed'
      sync_outcome: 'succeeded' | 'failed'
      task_status: 'pending' | 'completed'
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      chat_message_role: ['user', 'assistant'],
      lesson_audience: ['group', 'subgroups', 'unknown'],
      lesson_change_kind: [
        'changed',
        'rescheduled',
        'cancelled',
        'source_missing',
        'restored',
      ],
      lesson_status: ['scheduled', 'cancelled', 'withdrawn'],
      schedule_source_type: ['university_schedule', 'demo_seed'],
      sync_outcome: ['succeeded', 'failed'],
      task_status: ['pending', 'completed'],
    },
  },
} as const
