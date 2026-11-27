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
          chat_id: string
          content: string
          created_at: string
          id: string
          role: Database['public']['Enums']['chat_message_role']
        }
        Insert: {
          chat_id: string
          content: string
          created_at?: string
          id?: string
          role?: Database['public']['Enums']['chat_message_role']
        }
        Update: {
          chat_id?: string
          content?: string
          created_at?: string
          id?: string
          role?: Database['public']['Enums']['chat_message_role']
        }
        Relationships: [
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
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          owner_id: string
          read_at: string | null
          title: string
        }
        Insert: {
          body: string
          created_at?: string
          id?: string
          owner_id: string
          read_at?: string | null
          title: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          owner_id?: string
          read_at?: string | null
          title?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          created_at: string
          display_name: string | null
          group_id: string | null
          id: string
          subgroup_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          display_name?: string | null
          group_id?: string | null
          id: string
          subgroup_id?: string | null
          updated_at?: string
        }
        Update: {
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
      schedule_lessons: {
        Row: {
          audience: Database['public']['Enums']['lesson_audience']
          data_source_id: string
          ends_at: string
          external_id: string | null
          external_id_scope: string | null
          group_id: string
          id: string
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
          status?: Database['public']['Enums']['task_status']
          title?: string
          updated_at?: string
        }
        Relationships: []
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
    }
    Functions: {
      [_ in never]: never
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
