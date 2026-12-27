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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      ab_test_events: {
        Row: {
          created_at: string
          event_type: string
          id: string
          test_name: string
          topic_id: string | null
          user_agent: string | null
          variant: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          test_name: string
          topic_id?: string | null
          user_agent?: string | null
          variant: string
          visitor_id: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          test_name?: string
          topic_id?: string | null
          user_agent?: string | null
          variant?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ab_test_events_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ab_test_events_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      agencies: {
        Row: {
          created_at: string
          created_by: string | null
          currency: string
          hold_message: string | null
          id: string
          is_test: boolean
          name: string
          pot_balance: number
          status: string
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          sub_period_end: string | null
          sub_period_start: string | null
          sub_quantity: number | null
          sub_status: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          currency: string
          hold_message?: string | null
          id?: string
          is_test?: boolean
          name: string
          pot_balance?: number
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          sub_period_end?: string | null
          sub_period_start?: string | null
          sub_quantity?: number | null
          sub_status?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          currency?: string
          hold_message?: string | null
          id?: string
          is_test?: boolean
          name?: string
          pot_balance?: number
          status?: string
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          sub_period_end?: string | null
          sub_period_start?: string | null
          sub_quantity?: number | null
          sub_status?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      agency_alerts: {
        Row: {
          agency_id: string
          created_at: string
          emailed_at: string | null
          id: string
          level: string
          message: string | null
          period: string
          topic_id: string | null
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          level: string
          message?: string | null
          period: string
          topic_id?: string | null
        }
        Update: {
          agency_id?: string
          created_at?: string
          emailed_at?: string | null
          id?: string
          level?: string
          message?: string | null
          period?: string
          topic_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agency_alerts_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_enquiries: {
        Row: {
          agency: string
          contact_preference: string
          created_at: string
          customers: string
          email: string
          id: string
          name: string
          notification_email_id: string | null
          phone: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          agency: string
          contact_preference: string
          created_at?: string
          customers: string
          email: string
          id?: string
          name: string
          notification_email_id?: string | null
          phone?: string | null
          updated_at?: string
        }
        Update: {
          agency?: string
          contact_preference?: string
          created_at?: string
          customers?: string
          email?: string
          id?: string
          name?: string
          notification_email_id?: string | null
          phone?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      agency_feeds: {
        Row: {
          agency_id: string
          allocation_balance: number
          allowance_balance: number
          allowance_period: string | null
          client_name: string | null
          created_at: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          agency_id: string
          allocation_balance?: number
          allowance_balance?: number
          allowance_period?: string | null
          client_name?: string | null
          created_at?: string
          topic_id: string
        }
        Update: {
          agency_id?: string
          allocation_balance?: number
          allowance_balance?: number
          allowance_period?: string | null
          client_name?: string | null
          created_at?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_feeds_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_feeds_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "agency_feeds_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_invites: {
        Row: {
          accepted_at: string | null
          agency_id: string
          created_at: string
          email: string
          id: string
          invited_by: string | null
          role: string
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          agency_id: string
          created_at?: string
          email: string
          id?: string
          invited_by?: string | null
          role?: string
        }
        Update: {
          accepted_at?: string | null
          agency_id?: string
          created_at?: string
          email?: string
          id?: string
          invited_by?: string | null
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_invites_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_ledger: {
        Row: {
          actor_id: string | null
          agency_id: string
          allowance_after: number | null
          amount_paid: number | null
          created_at: string
          credits: number
          currency: string | null
          feed_after: number | null
          id: string
          invoice_ref: string | null
          kind: string
          note: string | null
          pot_after: number | null
          ref_id: string | null
          source: string | null
          spend_kind: string | null
          stripe_ref: string | null
          topic_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          agency_id: string
          allowance_after?: number | null
          amount_paid?: number | null
          created_at?: string
          credits: number
          currency?: string | null
          feed_after?: number | null
          id?: string
          invoice_ref?: string | null
          kind: string
          note?: string | null
          pot_after?: number | null
          ref_id?: string | null
          source?: string | null
          spend_kind?: string | null
          stripe_ref?: string | null
          topic_id?: string | null
        }
        Update: {
          actor_id?: string | null
          agency_id?: string
          allowance_after?: number | null
          amount_paid?: number | null
          created_at?: string
          credits?: number
          currency?: string | null
          feed_after?: number | null
          id?: string
          invoice_ref?: string | null
          kind?: string
          note?: string | null
          pot_after?: number | null
          ref_id?: string | null
          source?: string | null
          spend_kind?: string | null
          stripe_ref?: string | null
          topic_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "agency_ledger_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_members: {
        Row: {
          added_by: string | null
          agency_id: string
          created_at: string
          role: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          agency_id: string
          created_at?: string
          role?: string
          user_id: string
        }
        Update: {
          added_by?: string | null
          agency_id?: string
          created_at?: string
          role?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "agency_members_agency_id_fkey"
            columns: ["agency_id"]
            isOneToOne: false
            referencedRelation: "agencies"
            referencedColumns: ["id"]
          },
        ]
      }
      agency_overheads: {
        Row: {
          curatr_share_pct: number
          currency: string
          id: string
          monthly_cost: number
          notes: string | null
          service: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          curatr_share_pct?: number
          currency?: string
          id?: string
          monthly_cost?: number
          notes?: string | null
          service: string
          updated_at?: string
        }
        Update: {
          curatr_share_pct?: number
          currency?: string
          id?: string
          monthly_cost?: number
          notes?: string | null
          service?: string
          updated_at?: string
        }
        Relationships: []
      }
      ai_provider_daily: {
        Row: {
          calls: number
          day: string
          deepseek_balance_usd: number | null
          fallbacks: number
          provider: string
          spend_credits: number | null
          spend_usd: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          calls?: number
          day: string
          deepseek_balance_usd?: number | null
          fallbacks?: number
          provider: string
          spend_credits?: number | null
          spend_usd?: number | null
          updated_at?: string
        }
        Update: {
          calls?: number
          day?: string
          deepseek_balance_usd?: number | null
          fallbacks?: number
          provider?: string
          spend_credits?: number | null
          spend_usd?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      api_usage: {
        Row: {
          check_result: string | null
          cost_usd: number | null
          created_at: string | null
          credits: number | null
          escalated: boolean | null
          failed_checks: string[] | null
          fallback_reason: string | null
          id: string
          input_tokens: number | null
          is_test: boolean
          item_ref: string | null
          job_run_id: string | null
          kinds: string[] | null
          ladder_run: string | null
          model: string | null
          operation: string
          outcome: string | null
          output_tokens: number | null
          quota_units: number | null
          region: string | null
          rung: number | null
          service_name: string
          source_id: string | null
          tokens_used: number | null
          topic_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          check_result?: string | null
          cost_usd?: number | null
          created_at?: string | null
          credits?: number | null
          escalated?: boolean | null
          failed_checks?: string[] | null
          fallback_reason?: string | null
          id?: string
          input_tokens?: number | null
          is_test?: boolean
          item_ref?: string | null
          job_run_id?: string | null
          kinds?: string[] | null
          ladder_run?: string | null
          model?: string | null
          operation: string
          outcome?: string | null
          output_tokens?: number | null
          quota_units?: number | null
          region?: string | null
          rung?: number | null
          service_name: string
          source_id?: string | null
          tokens_used?: number | null
          topic_id?: string | null
          user_id?: string | null
        }
        Update: {
          check_result?: string | null
          cost_usd?: number | null
          created_at?: string | null
          credits?: number | null
          escalated?: boolean | null
          failed_checks?: string[] | null
          fallback_reason?: string | null
          id?: string
          input_tokens?: number | null
          is_test?: boolean
          item_ref?: string | null
          job_run_id?: string | null
          kinds?: string[] | null
          ladder_run?: string | null
          model?: string | null
          operation?: string
          outcome?: string | null
          output_tokens?: number | null
          quota_units?: number | null
          region?: string | null
          rung?: number | null
          service_name?: string
          source_id?: string | null
          tokens_used?: number | null
          topic_id?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "api_usage_job_run_id_fkey"
            columns: ["job_run_id"]
            isOneToOne: false
            referencedRelation: "job_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      article_duplicates: {
        Row: {
          created_at: string
          detection_method: string
          duplicate_article_id: string
          id: string
          original_article_id: string
          similarity_score: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detection_method: string
          duplicate_article_id: string
          id?: string
          original_article_id: string
          similarity_score: number
        }
        Update: {
          created_at?: string
          detection_method?: string
          duplicate_article_id?: string
          id?: string
          original_article_id?: string
          similarity_score?: number
        }
        Relationships: [
          {
            foreignKeyName: "article_duplicates_duplicate_article_id_fkey"
            columns: ["duplicate_article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_duplicates_original_article_id_fkey"
            columns: ["original_article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      article_duplicates_pending: {
        Row: {
          created_at: string
          detection_method: string
          duplicate_article_id: string
          id: string
          merged_at: string | null
          merged_by: string | null
          original_article_id: string
          similarity_score: number
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          detection_method: string
          duplicate_article_id: string
          id?: string
          merged_at?: string | null
          merged_by?: string | null
          original_article_id: string
          similarity_score: number
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          detection_method?: string
          duplicate_article_id?: string
          id?: string
          merged_at?: string | null
          merged_by?: string | null
          original_article_id?: string
          similarity_score?: number
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "article_duplicates_pending_duplicate_article_id_fkey"
            columns: ["duplicate_article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_duplicates_pending_original_article_id_fkey"
            columns: ["original_article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
        ]
      }
      articles: {
        Row: {
          author: string | null
          body: string | null
          canonical_url: string | null
          category: string | null
          content_checksum: string | null
          content_quality_score: number | null
          copyright_flags: Json | null
          created_at: string
          extraction_attempts: number | null
          id: string
          image_credit: string | null
          image_url: string | null
          import_metadata: Json | null
          keywords: string[] | null
          language: string | null
          last_extraction_attempt: string | null
          originality_confidence: number | null
          processing_status: string
          published_at: string | null
          reading_time_minutes: number | null
          region: string | null
          regional_relevance_score: number | null
          search: unknown
          source_id: string | null
          source_url: string
          summary: string | null
          tags: string[] | null
          title: string
          topic_id: string | null
          updated_at: string
          word_count: number | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          body?: string | null
          canonical_url?: string | null
          category?: string | null
          content_checksum?: string | null
          content_quality_score?: number | null
          copyright_flags?: Json | null
          created_at?: string
          extraction_attempts?: number | null
          id?: string
          image_credit?: string | null
          image_url?: string | null
          import_metadata?: Json | null
          keywords?: string[] | null
          language?: string | null
          last_extraction_attempt?: string | null
          originality_confidence?: number | null
          processing_status?: string
          published_at?: string | null
          reading_time_minutes?: number | null
          region?: string | null
          regional_relevance_score?: number | null
          search?: unknown
          source_id?: string | null
          source_url: string
          summary?: string | null
          tags?: string[] | null
          title: string
          topic_id?: string | null
          updated_at?: string
          word_count?: number | null
        }
        Update: {
          author?: string | null
          body?: string | null
          canonical_url?: string | null
          category?: string | null
          content_checksum?: string | null
          content_quality_score?: number | null
          copyright_flags?: Json | null
          created_at?: string
          extraction_attempts?: number | null
          id?: string
          image_credit?: string | null
          image_url?: string | null
          import_metadata?: Json | null
          keywords?: string[] | null
          language?: string | null
          last_extraction_attempt?: string | null
          originality_confidence?: number | null
          processing_status?: string
          published_at?: string | null
          reading_time_minutes?: number | null
          region?: string | null
          regional_relevance_score?: number | null
          search?: unknown
          source_id?: string | null
          source_url?: string
          summary?: string | null
          tags?: string[] | null
          title?: string
          topic_id?: string | null
          updated_at?: string
          word_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "articles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      automated_insight_cards: {
        Row: {
          card_type: string
          created_at: string | null
          display_count: number | null
          display_frequency: number | null
          headline: string
          id: string
          insight_data: Json | null
          is_published: boolean | null
          is_visible: boolean | null
          last_shown_at: string | null
          relevance_score: number | null
          slides: Json | null
          topic_id: string
          updated_at: string | null
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          card_type: string
          created_at?: string | null
          display_count?: number | null
          display_frequency?: number | null
          headline: string
          id?: string
          insight_data?: Json | null
          is_published?: boolean | null
          is_visible?: boolean | null
          last_shown_at?: string | null
          relevance_score?: number | null
          slides?: Json | null
          topic_id: string
          updated_at?: string | null
          valid_until: string
        }
        Update: {
          card_type?: string
          created_at?: string | null
          display_count?: number | null
          display_frequency?: number | null
          headline?: string
          id?: string
          insight_data?: Json | null
          is_published?: boolean | null
          is_visible?: boolean | null
          last_shown_at?: string | null
          relevance_score?: number | null
          slides?: Json | null
          topic_id?: string
          updated_at?: string | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "automated_insight_cards_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "automated_insight_cards_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      billing_exempt_changes: {
        Row: {
          changed_by: string | null
          created_at: string
          exempt: boolean
          id: string
          note: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          changed_by?: string | null
          created_at?: string
          exempt: boolean
          id?: string
          note?: string | null
          user_id: string
        }
        Update: {
          changed_by?: string | null
          created_at?: string
          exempt?: boolean
          id?: string
          note?: string | null
          user_id?: string
        }
        Relationships: []
      }
      carousel_exports: {
        Row: {
          created_at: string
          error_message: string | null
          export_formats: NonNullable<Json>
          file_paths: NonNullable<Json>
          id: string
          status: string
          story_id: string
          updated_at: string
          zip_url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          export_formats?: NonNullable<Json>
          file_paths?: NonNullable<Json>
          id?: string
          status?: string
          story_id: string
          updated_at?: string
          zip_url?: string | null
        }
        Update: {
          created_at?: string
          error_message?: string | null
          export_formats?: NonNullable<Json>
          file_paths?: NonNullable<Json>
          id?: string
          status?: string
          story_id?: string
          updated_at?: string
          zip_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "carousel_exports_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: true
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      community_insights: {
        Row: {
          confidence_score: number | null
          content: string
          created_at: string
          expires_at: string | null
          id: string
          insight_type: string
          metadata: Json | null
          source_identifier: string
          source_type: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          confidence_score?: number | null
          content: string
          created_at?: string
          expires_at?: string | null
          id?: string
          insight_type: string
          metadata?: Json | null
          source_identifier: string
          source_type?: string
          topic_id: string
        }
        Update: {
          confidence_score?: number | null
          content?: string
          created_at?: string
          expires_at?: string | null
          id?: string
          insight_type?: string
          metadata?: Json | null
          source_identifier?: string
          source_type?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "community_insights_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_insights_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      community_pulse_keywords: {
        Row: {
          analysis_date: string | null
          created_at: string | null
          id: string
          is_visible: boolean | null
          keyword: string
          most_active_thread_title: string | null
          most_active_thread_url: string | null
          negative_mentions: number | null
          positive_mentions: number | null
          representative_quote: string | null
          set_number: number | null
          subreddit: string | null
          topic_id: string
          total_mentions: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_date?: string | null
          created_at?: string | null
          id?: string
          is_visible?: boolean | null
          keyword: string
          most_active_thread_title?: string | null
          most_active_thread_url?: string | null
          negative_mentions?: number | null
          positive_mentions?: number | null
          representative_quote?: string | null
          set_number?: number | null
          subreddit?: string | null
          topic_id: string
          total_mentions?: number | null
          updated_at?: string | null
        }
        Update: {
          analysis_date?: string | null
          created_at?: string | null
          id?: string
          is_visible?: boolean | null
          keyword?: string
          most_active_thread_title?: string | null
          most_active_thread_url?: string | null
          negative_mentions?: number | null
          positive_mentions?: number | null
          representative_quote?: string | null
          set_number?: number | null
          subreddit?: string | null
          topic_id?: string
          total_mentions?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "community_pulse_keywords_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "community_pulse_keywords_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      content_generation_queue: {
        Row: {
          ai_provider: string | null
          article_id: string | null
          attempts: number
          audience_expertise:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          max_attempts: number
          result_data: Json | null
          shared_content_id: string | null
          slidetype: string
          started_at: string | null
          status: string
          tone: Database["public"]["Enums"]["tone_type"] | null
          topic_article_id: string | null
          writing_style: string | null
        }
        ComputedFields: never
        Insert: {
          ai_provider?: string | null
          article_id?: string | null
          attempts?: number
          audience_expertise?:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          max_attempts?: number
          result_data?: Json | null
          shared_content_id?: string | null
          slidetype?: string
          started_at?: string | null
          status?: string
          tone?: Database["public"]["Enums"]["tone_type"] | null
          topic_article_id?: string | null
          writing_style?: string | null
        }
        Update: {
          ai_provider?: string | null
          article_id?: string | null
          attempts?: number
          audience_expertise?:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          max_attempts?: number
          result_data?: Json | null
          shared_content_id?: string | null
          slidetype?: string
          started_at?: string | null
          status?: string
          tone?: Database["public"]["Enums"]["tone_type"] | null
          topic_article_id?: string | null
          writing_style?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_generation_queue_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_generation_queue_shared_content_id_fkey"
            columns: ["shared_content_id"]
            isOneToOne: false
            referencedRelation: "shared_article_content"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_generation_queue_topic_article_id_fkey"
            columns: ["topic_article_id"]
            isOneToOne: false
            referencedRelation: "topic_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      content_sources: {
        Row: {
          added_by: string | null
          added_via: string | null
          articles_scraped: number | null
          avg_response_time_ms: number | null
          canonical_domain: string | null
          confirmed_arc_section: string | null
          consecutive_failures: number | null
          content_type: string | null
          created_at: string | null
          credibility_score: number | null
          feed_url: string | null
          id: string
          is_active: boolean | null
          is_blacklisted: boolean | null
          is_critical: boolean | null
          is_own: boolean
          is_whitelisted: boolean | null
          last_failure_at: string | null
          last_failure_reason: string | null
          last_method_execution_ms: number | null
          last_scraped_at: string | null
          last_successful_method: string | null
          own_mode: string
          own_path: string | null
          quality_metrics: Json | null
          recommend_replacement: boolean | null
          region: string | null
          scrape_frequency_hours: number | null
          scraping_config: Json | null
          scraping_method: string | null
          source_name: string
          source_type: string | null
          success_rate: number | null
          topic_id: string | null
          total_failures: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          added_via?: string | null
          articles_scraped?: number | null
          avg_response_time_ms?: number | null
          canonical_domain?: string | null
          confirmed_arc_section?: string | null
          consecutive_failures?: number | null
          content_type?: string | null
          created_at?: string | null
          credibility_score?: number | null
          feed_url?: string | null
          id?: string
          is_active?: boolean | null
          is_blacklisted?: boolean | null
          is_critical?: boolean | null
          is_own?: boolean
          is_whitelisted?: boolean | null
          last_failure_at?: string | null
          last_failure_reason?: string | null
          last_method_execution_ms?: number | null
          last_scraped_at?: string | null
          last_successful_method?: string | null
          own_mode?: string
          own_path?: string | null
          quality_metrics?: Json | null
          recommend_replacement?: boolean | null
          region?: string | null
          scrape_frequency_hours?: number | null
          scraping_config?: Json | null
          scraping_method?: string | null
          source_name: string
          source_type?: string | null
          success_rate?: number | null
          topic_id?: string | null
          total_failures?: number | null
          updated_at?: string | null
        }
        Update: {
          added_by?: string | null
          added_via?: string | null
          articles_scraped?: number | null
          avg_response_time_ms?: number | null
          canonical_domain?: string | null
          confirmed_arc_section?: string | null
          consecutive_failures?: number | null
          content_type?: string | null
          created_at?: string | null
          credibility_score?: number | null
          feed_url?: string | null
          id?: string
          is_active?: boolean | null
          is_blacklisted?: boolean | null
          is_critical?: boolean | null
          is_own?: boolean
          is_whitelisted?: boolean | null
          last_failure_at?: string | null
          last_failure_reason?: string | null
          last_method_execution_ms?: number | null
          last_scraped_at?: string | null
          last_successful_method?: string | null
          own_mode?: string
          own_path?: string | null
          quality_metrics?: Json | null
          recommend_replacement?: boolean | null
          region?: string | null
          scrape_frequency_hours?: number | null
          scraping_config?: Json | null
          scraping_method?: string | null
          source_name?: string
          source_type?: string | null
          success_rate?: number | null
          topic_id?: string | null
          total_failures?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "content_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      credit_grants: {
        Row: {
          created_at: string
          expires_at: string | null
          grant_type: string
          id: string
          metadata: NonNullable<Json>
          original_amount: number
          remaining_amount: number
          source_key: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string | null
          grant_type: string
          id?: string
          metadata?: NonNullable<Json>
          original_amount: number
          remaining_amount: number
          source_key: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string | null
          grant_type?: string
          id?: string
          metadata?: NonNullable<Json>
          original_amount?: number
          remaining_amount?: number
          source_key?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_transactions: {
        Row: {
          created_at: string
          credits_amount: number
          credits_balance_after: number
          description: string | null
          grant_allocations: NonNullable<Json>
          id: string
          idempotency_key: string | null
          metadata: Json | null
          related_story_id: string | null
          released_at: string | null
          settled_at: string | null
          status: string
          transaction_type: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          credits_amount: number
          credits_balance_after: number
          description?: string | null
          grant_allocations?: NonNullable<Json>
          id?: string
          idempotency_key?: string | null
          metadata?: Json | null
          related_story_id?: string | null
          released_at?: string | null
          settled_at?: string | null
          status?: string
          transaction_type: string
          user_id: string
        }
        Update: {
          created_at?: string
          credits_amount?: number
          credits_balance_after?: number
          description?: string | null
          grant_allocations?: NonNullable<Json>
          id?: string
          idempotency_key?: string | null
          metadata?: Json | null
          related_story_id?: string | null
          released_at?: string | null
          settled_at?: string | null
          status?: string
          transaction_type?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_transactions_related_story_id_fkey"
            columns: ["related_story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      curator_topic_state: {
        Row: {
          created_at: string
          desk_last_looked_at: string | null
          dismissed_milestones: string[]
          topic_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          desk_last_looked_at?: string | null
          dismissed_milestones?: string[]
          topic_id: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          desk_last_looked_at?: string | null
          dismissed_milestones?: string[]
          topic_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "curator_topic_state_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "curator_topic_state_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      daily_content_availability: {
        Row: {
          articles_scraped_count: number | null
          auto_scrape_completed_at: string | null
          auto_scrape_triggered: boolean | null
          check_date: string
          check_duration_ms: number | null
          created_at: string | null
          discovery_method: string | null
          error_message: string | null
          id: string
          new_urls_found: number
          source_id: string
          success: boolean
          topic_id: string
          topic_relevant_urls: number | null
          total_urls_discovered: number
          updated_at: string | null
          urls_already_seen: number
        }
        ComputedFields: never
        Insert: {
          articles_scraped_count?: number | null
          auto_scrape_completed_at?: string | null
          auto_scrape_triggered?: boolean | null
          check_date?: string
          check_duration_ms?: number | null
          created_at?: string | null
          discovery_method?: string | null
          error_message?: string | null
          id?: string
          new_urls_found?: number
          source_id: string
          success?: boolean
          topic_id: string
          topic_relevant_urls?: number | null
          total_urls_discovered?: number
          updated_at?: string | null
          urls_already_seen?: number
        }
        Update: {
          articles_scraped_count?: number | null
          auto_scrape_completed_at?: string | null
          auto_scrape_triggered?: boolean | null
          check_date?: string
          check_duration_ms?: number | null
          created_at?: string | null
          discovery_method?: string | null
          error_message?: string | null
          id?: string
          new_urls_found?: number
          source_id?: string
          success?: boolean
          topic_id?: string
          topic_relevant_urls?: number | null
          total_urls_discovered?: number
          updated_at?: string | null
          urls_already_seen?: number
        }
        Relationships: [
          {
            foreignKeyName: "daily_content_availability_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_content_availability_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_content_availability_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "daily_content_availability_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      discarded_articles: {
        Row: {
          created_at: string
          discarded_at: string
          discarded_by: string | null
          discarded_reason: string
          id: string
          normalized_url: string
          source_id: string | null
          title: string | null
          topic_id: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discarded_at?: string
          discarded_by?: string | null
          discarded_reason: string
          id?: string
          normalized_url: string
          source_id?: string | null
          title?: string | null
          topic_id?: string | null
          url: string
        }
        Update: {
          created_at?: string
          discarded_at?: string
          discarded_by?: string | null
          discarded_reason?: string
          id?: string
          normalized_url?: string
          source_id?: string | null
          title?: string | null
          topic_id?: string | null
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "discarded_articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discarded_articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discarded_articles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "discarded_articles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      email_segments: {
        Row: {
          created_at: string
          id: string
          include_events: boolean
          intro_heading: string | null
          intro_text: string | null
          is_active: boolean
          name: string
          signup_source: string | null
          source_domain: string | null
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          include_events?: boolean
          intro_heading?: string | null
          intro_text?: string | null
          is_active?: boolean
          name: string
          signup_source?: string | null
          source_domain?: string | null
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          include_events?: boolean
          intro_heading?: string | null
          intro_text?: string | null
          is_active?: boolean
          name?: string
          signup_source?: string | null
          source_domain?: string | null
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "email_segments_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "email_segments_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      error_notifications: {
        Row: {
          created_at: string
          delivered_at: string | null
          id: string
          notification_type: string
          read_at: string | null
          ticket_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          notification_type?: string
          read_at?: string | null
          ticket_id: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          delivered_at?: string | null
          id?: string
          notification_type?: string
          read_at?: string | null
          ticket_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "error_notifications_ticket_id_fkey"
            columns: ["ticket_id"]
            isOneToOne: false
            referencedRelation: "error_tickets"
            referencedColumns: ["id"]
          },
        ]
      }
      error_tickets: {
        Row: {
          archived_at: string | null
          assigned_to: string | null
          context_data: Json | null
          created_at: string
          error_code: string | null
          error_details: string
          id: string
          resolution_notes: string | null
          resolved_at: string | null
          severity: string | null
          source_info: NonNullable<Json>
          stack_trace: string | null
          status: string
          ticket_type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          assigned_to?: string | null
          context_data?: Json | null
          created_at?: string
          error_code?: string | null
          error_details: string
          id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          severity?: string | null
          source_info?: NonNullable<Json>
          stack_trace?: string | null
          status?: string
          ticket_type: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          assigned_to?: string | null
          context_data?: Json | null
          created_at?: string
          error_code?: string | null
          error_details?: string
          id?: string
          resolution_notes?: string | null
          resolved_at?: string | null
          severity?: string | null
          source_info?: NonNullable<Json>
          stack_trace?: string | null
          status?: string
          ticket_type?: string
          updated_at?: string
        }
        Relationships: []
      }
      event_captions: {
        Row: {
          created_at: string
          edited_at: string | null
          edited_by: string | null
          event_id: string
          id: string
          language: string
          platform: string
          source_hash: string | null
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          event_id: string
          id?: string
          language?: string
          platform: string
          source_hash?: string | null
          text?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          event_id?: string
          id?: string
          language?: string
          platform?: string
          source_hash?: string | null
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_captions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_clicks: {
        Row: {
          click_date: string
          created_at: string
          event_id: string
          id: string
          kind: string
          topic_id: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          click_date?: string
          created_at?: string
          event_id: string
          id?: string
          kind?: string
          topic_id: string
          visitor_id: string
        }
        Update: {
          click_date?: string
          created_at?: string
          event_id?: string
          id?: string
          kind?: string
          topic_id?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_clicks_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_clicks_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      event_copy: {
        Row: {
          created_at: string
          edited_at: string | null
          edited_by: string | null
          event_id: string
          generated_at: string | null
          id: string
          kind: string
          language: string
          source_hash: string | null
          text: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          event_id: string
          generated_at?: string | null
          id?: string
          kind: string
          language: string
          source_hash?: string | null
          text?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          edited_at?: string | null
          edited_by?: string | null
          event_id?: string
          generated_at?: string | null
          id?: string
          kind?: string
          language?: string
          source_hash?: string | null
          text?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_copy_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_duplicate_decisions: {
        Row: {
          created_at: string
          decided_by: string | null
          decision: string
          event_id: string
          id: string
          other_event_id: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_by?: string | null
          decision: string
          event_id: string
          id?: string
          other_event_id: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_by?: string | null
          decision?: string
          event_id?: string
          id?: string
          other_event_id?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_duplicate_decisions_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_duplicate_decisions_other_event_id_fkey"
            columns: ["other_event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_duplicate_decisions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_duplicate_decisions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      event_field_edits: {
        Row: {
          edited_at: string
          edited_by: string | null
          event_id: string
          field: string
        }
        ComputedFields: never
        Insert: {
          edited_at?: string
          edited_by?: string | null
          event_id: string
          field: string
        }
        Update: {
          edited_at?: string
          edited_by?: string | null
          event_id?: string
          field?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_field_edits_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      event_sources: {
        Row: {
          auto_publish: boolean
          consecutive_empty_checks: number
          consecutive_failures: number
          created_at: string
          created_by: string | null
          id: string
          is_active: boolean
          kind: string
          last_checked_at: string | null
          last_error: string | null
          last_event_count: number | null
          last_good_read: Json | null
          last_new_at: string | null
          method: string | null
          name: string
          next_check_after: string | null
          page_fingerprint: string | null
          page_read_at: string | null
          quiet_reads: number
          reader_model: string | null
          reader_model_checked_at: string | null
          topic_id: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          auto_publish?: boolean
          consecutive_empty_checks?: number
          consecutive_failures?: number
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_event_count?: number | null
          last_good_read?: Json | null
          last_new_at?: string | null
          method?: string | null
          name: string
          next_check_after?: string | null
          page_fingerprint?: string | null
          page_read_at?: string | null
          quiet_reads?: number
          reader_model?: string | null
          reader_model_checked_at?: string | null
          topic_id: string
          updated_at?: string
          url: string
        }
        Update: {
          auto_publish?: boolean
          consecutive_empty_checks?: number
          consecutive_failures?: number
          created_at?: string
          created_by?: string | null
          id?: string
          is_active?: boolean
          kind?: string
          last_checked_at?: string | null
          last_error?: string | null
          last_event_count?: number | null
          last_good_read?: Json | null
          last_new_at?: string | null
          method?: string | null
          name?: string
          next_check_after?: string | null
          page_fingerprint?: string | null
          page_read_at?: string | null
          quiet_reads?: number
          reader_model?: string | null
          reader_model_checked_at?: string | null
          topic_id?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "event_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          age_limit: string | null
          approved_at: string | null
          area_confirmed: boolean
          category: string | null
          category_ai_checked: boolean
          category_locked: boolean
          created_at: string
          created_by: string | null
          description: string | null
          description_edited: boolean
          end_date: string | null
          end_time: string | null
          event_hashtags: string[]
          event_source_id: string | null
          event_type: string
          exclusion_reason: string | null
          external_id: string | null
          festival: string | null
          flags: string[]
          genre: string | null
          id: string
          image_edited: boolean
          image_framing: Json | null
          image_hidden: boolean
          image_original_path: string | null
          image_path: string | null
          image_source_url: string | null
          image_status: string | null
          is_free: boolean | null
          kept_by_owner: boolean
          location: string | null
          price: string | null
          rank_position: number | null
          relevance_score: number | null
          review_flags: string[]
          run_start: string | null
          source_api: string | null
          source_hash: string | null
          source_name: string | null
          source_subtitle: string | null
          source_tags: string[]
          source_url: string | null
          start_date: string
          start_time: string | null
          status: string
          tags: string[] | null
          ticket_note: string | null
          ticket_url: string | null
          title: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          age_limit?: string | null
          approved_at?: string | null
          area_confirmed?: boolean
          category?: string | null
          category_ai_checked?: boolean
          category_locked?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          description_edited?: boolean
          end_date?: string | null
          end_time?: string | null
          event_hashtags?: string[]
          event_source_id?: string | null
          event_type?: string
          exclusion_reason?: string | null
          external_id?: string | null
          festival?: string | null
          flags?: string[]
          genre?: string | null
          id?: string
          image_edited?: boolean
          image_framing?: Json | null
          image_hidden?: boolean
          image_original_path?: string | null
          image_path?: string | null
          image_source_url?: string | null
          image_status?: string | null
          is_free?: boolean | null
          kept_by_owner?: boolean
          location?: string | null
          price?: string | null
          rank_position?: number | null
          relevance_score?: number | null
          review_flags?: string[]
          run_start?: string | null
          source_api?: string | null
          source_hash?: string | null
          source_name?: string | null
          source_subtitle?: string | null
          source_tags?: string[]
          source_url?: string | null
          start_date: string
          start_time?: string | null
          status?: string
          tags?: string[] | null
          ticket_note?: string | null
          ticket_url?: string | null
          title: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          age_limit?: string | null
          approved_at?: string | null
          area_confirmed?: boolean
          category?: string | null
          category_ai_checked?: boolean
          category_locked?: boolean
          created_at?: string
          created_by?: string | null
          description?: string | null
          description_edited?: boolean
          end_date?: string | null
          end_time?: string | null
          event_hashtags?: string[]
          event_source_id?: string | null
          event_type?: string
          exclusion_reason?: string | null
          external_id?: string | null
          festival?: string | null
          flags?: string[]
          genre?: string | null
          id?: string
          image_edited?: boolean
          image_framing?: Json | null
          image_hidden?: boolean
          image_original_path?: string | null
          image_path?: string | null
          image_source_url?: string | null
          image_status?: string | null
          is_free?: boolean | null
          kept_by_owner?: boolean
          location?: string | null
          price?: string | null
          rank_position?: number | null
          relevance_score?: number | null
          review_flags?: string[]
          run_start?: string | null
          source_api?: string | null
          source_hash?: string | null
          source_name?: string | null
          source_subtitle?: string | null
          source_tags?: string[]
          source_url?: string | null
          start_date?: string
          start_time?: string | null
          status?: string
          tags?: string[] | null
          ticket_note?: string | null
          ticket_url?: string | null
          title?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "events_event_source_id_fkey"
            columns: ["event_source_id"]
            isOneToOne: false
            referencedRelation: "event_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feature_flags: {
        Row: {
          config: Json | null
          created_at: string | null
          description: string | null
          enabled: boolean | null
          flag_name: string
          id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          config?: Json | null
          created_at?: string | null
          description?: string | null
          enabled?: boolean | null
          flag_name: string
          id?: string
          updated_at?: string | null
        }
        Update: {
          config?: Json | null
          created_at?: string | null
          description?: string | null
          enabled?: boolean | null
          flag_name?: string
          id?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      feed_api_tokens: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          last_used_at: string | null
          revoked_at: string | null
          rl_count: number
          rl_window_start: string
          token_hash: string
          token_prefix: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          rl_count?: number
          rl_window_start?: string
          token_hash: string
          token_prefix: string
          topic_id: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          last_used_at?: string | null
          revoked_at?: string | null
          rl_count?: number
          rl_window_start?: string
          token_hash?: string
          token_prefix?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_api_tokens_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_api_tokens_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_clicks: {
        Row: {
          click_date: string
          created_at: string
          id: string
          page_type: string | null
          referrer: string | null
          topic_id: string
          user_agent: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          click_date?: string
          created_at?: string
          id?: string
          page_type?: string | null
          referrer?: string | null
          topic_id: string
          user_agent?: string | null
          visitor_id: string
        }
        Update: {
          click_date?: string
          created_at?: string
          id?: string
          page_type?: string | null
          referrer?: string | null
          topic_id?: string
          user_agent?: string | null
          visitor_id?: string
        }
        Relationships: []
      }
      feed_cta_configs: {
        Row: {
          attribution_cta: string | null
          created_at: string
          engagement_question: string | null
          feed_name: string
          id: string
          is_active: boolean
          show_like_share: boolean
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attribution_cta?: string | null
          created_at?: string
          engagement_question?: string | null
          feed_name: string
          id?: string
          is_active?: boolean
          show_like_share?: boolean
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          attribution_cta?: string | null
          created_at?: string
          engagement_question?: string | null
          feed_name?: string
          id?: string
          is_active?: boolean
          show_like_share?: boolean
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_cta_configs_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_cta_configs_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_editorial_profiles: {
        Row: {
          auto_copy_days: number
          caption_templates: NonNullable<Json>
          created_at: string
          enabled: boolean
          event_hashtag_max: number
          event_hashtag_min: number
          fixed_hashtags: string[]
          flag_rules: NonNullable<Json>
          flags: string[]
          genres: NonNullable<Json>
          labels: NonNullable<Json>
          languages: string[]
          topic_id: string
          updated_at: string
          voice_rules: string[]
        }
        ComputedFields: never
        Insert: {
          auto_copy_days?: number
          caption_templates?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          event_hashtag_max?: number
          event_hashtag_min?: number
          fixed_hashtags?: string[]
          flag_rules?: NonNullable<Json>
          flags?: string[]
          genres?: NonNullable<Json>
          labels?: NonNullable<Json>
          languages?: string[]
          topic_id: string
          updated_at?: string
          voice_rules?: string[]
        }
        Update: {
          auto_copy_days?: number
          caption_templates?: NonNullable<Json>
          created_at?: string
          enabled?: boolean
          event_hashtag_max?: number
          event_hashtag_min?: number
          fixed_hashtags?: string[]
          flag_rules?: NonNullable<Json>
          flags?: string[]
          genres?: NonNullable<Json>
          labels?: NonNullable<Json>
          languages?: string[]
          topic_id?: string
          updated_at?: string
          voice_rules?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "feed_editorial_profiles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_editorial_profiles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_handover_tokens: {
        Row: {
          created_at: string
          created_by: string
          expires_at: string
          id: string
          token_hash: string
          topic_id: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by: string
          expires_at?: string
          id?: string
          token_hash: string
          topic_id: string
          used_at?: string | null
        }
        Update: {
          created_at?: string
          created_by?: string
          expires_at?: string
          id?: string
          token_hash?: string
          topic_id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feed_handover_tokens_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_handover_tokens_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_health: {
        Row: {
          broken_sources: number
          changed_at: string
          checked_at: string
          emailed_at: string | null
          health_basis: string
          last_event_at: string | null
          owner_action: string | null
          reason: string | null
          red_since: string | null
          status: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          broken_sources?: number
          changed_at?: string
          checked_at?: string
          emailed_at?: string | null
          health_basis?: string
          last_event_at?: string | null
          owner_action?: string | null
          reason?: string | null
          red_since?: string | null
          status?: string
          topic_id: string
        }
        Update: {
          broken_sources?: number
          changed_at?: string
          checked_at?: string
          emailed_at?: string | null
          health_basis?: string
          last_event_at?: string | null
          owner_action?: string | null
          reason?: string | null
          red_since?: string | null
          status?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_health_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_health_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_idea_usage: {
        Row: {
          created_at: string
          day: string
          uses: number
          visitor_key: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          day: string
          uses?: number
          visitor_key: string
        }
        Update: {
          created_at?: string
          day?: string
          uses?: number
          visitor_key?: string
        }
        Relationships: []
      }
      feed_leads: {
        Row: {
          blueprint: Json | null
          created_at: string
          email: string | null
          id: string
          input_type: string
          input_value: string
          nudge_sent_at: string | null
          topic_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          blueprint?: Json | null
          created_at?: string
          email?: string | null
          id?: string
          input_type?: string
          input_value: string
          nudge_sent_at?: string | null
          topic_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          blueprint?: Json | null
          created_at?: string
          email?: string | null
          id?: string
          input_type?: string
          input_value?: string
          nudge_sent_at?: string | null
          topic_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      feed_link_arrivals: {
        Row: {
          arrival_date: string
          created_at: string
          id: number
          link_id: string
          topic_id: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          arrival_date: string
          created_at?: string
          id?: never
          link_id: string
          topic_id: string
          visitor_id: string
        }
        Update: {
          arrival_date?: string
          created_at?: string
          id?: never
          link_id?: string
          topic_id?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_link_arrivals_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "feed_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_link_arrivals_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_link_arrivals_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_links: {
        Row: {
          archived_at: string | null
          created_at: string
          created_by: string | null
          id: string
          name: string
          tag: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          tag: string
          topic_id: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          tag?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_links_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_links_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_slack: {
        Row: {
          channel: string | null
          channel_id: string | null
          connected_at: string | null
          connected_by: string | null
          connected_by_name: string | null
          connected_via: string | null
          created_at: string
          enabled: boolean
          enabled_at: string | null
          id: string
          mode: string
          off_reason: string | null
          team_name: string | null
          topic_id: string
          updated_at: string
          webhook_url: string
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          channel_id?: string | null
          connected_at?: string | null
          connected_by?: string | null
          connected_by_name?: string | null
          connected_via?: string | null
          created_at?: string
          enabled?: boolean
          enabled_at?: string | null
          id?: string
          mode?: string
          off_reason?: string | null
          team_name?: string | null
          topic_id: string
          updated_at?: string
          webhook_url: string
        }
        Update: {
          channel?: string | null
          channel_id?: string | null
          connected_at?: string | null
          connected_by?: string | null
          connected_by_name?: string | null
          connected_via?: string | null
          created_at?: string
          enabled?: boolean
          enabled_at?: string | null
          id?: string
          mode?: string
          off_reason?: string | null
          team_name?: string | null
          topic_id?: string
          updated_at?: string
          webhook_url?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_slack_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_slack_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_slack_connects: {
        Row: {
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          expires_at: string
          id: string
          kind: string
          link_id: string | null
          redirect_uri: string | null
          slack_id: string | null
          token_hash: string
          topic_id: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at: string
          id?: string
          kind: string
          link_id?: string | null
          redirect_uri?: string | null
          slack_id?: string | null
          token_hash: string
          topic_id: string
          used_at?: string | null
        }
        Update: {
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          expires_at?: string
          id?: string
          kind?: string
          link_id?: string | null
          redirect_uri?: string | null
          slack_id?: string | null
          token_hash?: string
          topic_id?: string
          used_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feed_slack_connects_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "feed_slack_connects"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_slack_connects_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_slack_connects_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_slack_sends: {
        Row: {
          channel: string | null
          created_at: string
          detail: string | null
          finished_at: string | null
          headline: string | null
          id: string
          kind: string
          route: string
          slack_id: string | null
          status: string
          story_id: string | null
          topic_article_id: string | null
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string | null
          created_at?: string
          detail?: string | null
          finished_at?: string | null
          headline?: string | null
          id?: string
          kind?: string
          route?: string
          slack_id?: string | null
          status?: string
          story_id?: string | null
          topic_article_id?: string | null
          topic_id: string
        }
        Update: {
          channel?: string | null
          created_at?: string
          detail?: string | null
          finished_at?: string | null
          headline?: string | null
          id?: string
          kind?: string
          route?: string
          slack_id?: string | null
          status?: string
          story_id?: string | null
          topic_article_id?: string | null
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_slack_sends_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_slack_sends_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_temperature: {
        Row: {
          arrived_24h: number
          arrived_7d: number
          below_normal: boolean
          checked_at: string
          feed_name: string
          is_customer: boolean
          last_published_at: string | null
          normal_24h: number
          normal_7d: number
          slug: string | null
          sources_broken: number
          sources_healthy: number
          sources_quiet: number
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          arrived_24h?: number
          arrived_7d?: number
          below_normal?: boolean
          checked_at?: string
          feed_name: string
          is_customer?: boolean
          last_published_at?: string | null
          normal_24h?: number
          normal_7d?: number
          slug?: string | null
          sources_broken?: number
          sources_healthy?: number
          sources_quiet?: number
          topic_id: string
        }
        Update: {
          arrived_24h?: number
          arrived_7d?: number
          below_normal?: boolean
          checked_at?: string
          feed_name?: string
          is_customer?: boolean
          last_published_at?: string | null
          normal_24h?: number
          normal_7d?: number
          slug?: string | null
          sources_broken?: number
          sources_healthy?: number
          sources_quiet?: number
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "feed_temperature_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feed_temperature_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      feed_visits: {
        Row: {
          created_at: string
          id: string
          is_internal: boolean
          page_type: string | null
          referrer: string | null
          topic_id: string
          user_agent: string | null
          visit_date: string
          visit_timestamp: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_internal?: boolean
          page_type?: string | null
          referrer?: string | null
          topic_id: string
          user_agent?: string | null
          visit_date?: string
          visit_timestamp?: string
          visitor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_internal?: boolean
          page_type?: string | null
          referrer?: string | null
          topic_id?: string
          user_agent?: string | null
          visit_date?: string
          visit_timestamp?: string
          visitor_id?: string
        }
        Relationships: []
      }
      film_plays: {
        Row: {
          created_at: string
          id: string
          milestone: string
          play_date: string
          referrer_host: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          milestone: string
          play_date?: string
          referrer_host?: string | null
          visitor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          milestone?: string
          play_date?: string
          referrer_host?: string | null
          visitor_id?: string
        }
        Relationships: []
      }
      illustration_batch_jobs: {
        Row: {
          attempts: number
          batch_id: string | null
          created_at: string
          custom_id: string
          error: string | null
          id: string
          image_url: string | null
          model: string
          prompt: string
          status: string
          story_id: string
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          batch_id?: string | null
          created_at?: string
          custom_id: string
          error?: string | null
          id?: string
          image_url?: string | null
          model: string
          prompt: string
          status?: string
          story_id: string
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          attempts?: number
          batch_id?: string | null
          created_at?: string
          custom_id?: string
          error?: string | null
          id?: string
          image_url?: string | null
          model?: string
          prompt?: string
          status?: string
          story_id?: string
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      image_bench_results: {
        Row: {
          cost_usd: number | null
          created_at: string
          duration_ms: number | null
          error: string | null
          id: string
          image_url: string | null
          model: string
          prompt: string | null
          prompt_variant: string
          quality: string
          reference_image_urls: string[] | null
          run_id: string
          size: string
          story_id: string | null
          story_title: string | null
          success: boolean
          topic_id: string | null
          updated_at: string
          verdict: string | null
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          image_url?: string | null
          model: string
          prompt?: string | null
          prompt_variant?: string
          quality: string
          reference_image_urls?: string[] | null
          run_id: string
          size?: string
          story_id?: string | null
          story_title?: string | null
          success?: boolean
          topic_id?: string | null
          updated_at?: string
          verdict?: string | null
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          duration_ms?: number | null
          error?: string | null
          id?: string
          image_url?: string | null
          model?: string
          prompt?: string | null
          prompt_variant?: string
          quality?: string
          reference_image_urls?: string[] | null
          run_id?: string
          size?: string
          story_id?: string | null
          story_title?: string | null
          success?: boolean
          topic_id?: string | null
          updated_at?: string
          verdict?: string | null
        }
        Relationships: []
      }
      image_generation_metrics: {
        Row: {
          cost_usd: number | null
          created_at: string
          credits: number | null
          generation_ms: number | null
          id: string
          is_automated: boolean
          model: string
          output_bytes: number | null
          prep_ms: number | null
          provider: string | null
          quality: string | null
          size: string | null
          story_id: string | null
          topic_id: string | null
          total_ms: number | null
          used_fallback: boolean
        }
        ComputedFields: never
        Insert: {
          cost_usd?: number | null
          created_at?: string
          credits?: number | null
          generation_ms?: number | null
          id?: string
          is_automated?: boolean
          model: string
          output_bytes?: number | null
          prep_ms?: number | null
          provider?: string | null
          quality?: string | null
          size?: string | null
          story_id?: string | null
          topic_id?: string | null
          total_ms?: number | null
          used_fallback?: boolean
        }
        Update: {
          cost_usd?: number | null
          created_at?: string
          credits?: number | null
          generation_ms?: number | null
          id?: string
          is_automated?: boolean
          model?: string
          output_bytes?: number | null
          prep_ms?: number | null
          provider?: string | null
          quality?: string | null
          size?: string | null
          story_id?: string | null
          topic_id?: string | null
          total_ms?: number | null
          used_fallback?: boolean
        }
        Relationships: []
      }
      image_generation_tests: {
        Row: {
          api_provider: string
          created_at: string
          error_message: string | null
          estimated_cost: number | null
          generation_time_ms: number | null
          id: string
          slide_id: string | null
          story_id: string | null
          style_reference_used: boolean | null
          success: boolean
          test_id: string | null
          updated_at: string
          visual_id: string | null
        }
        ComputedFields: never
        Insert: {
          api_provider: string
          created_at?: string
          error_message?: string | null
          estimated_cost?: number | null
          generation_time_ms?: number | null
          id?: string
          slide_id?: string | null
          story_id?: string | null
          style_reference_used?: boolean | null
          success?: boolean
          test_id?: string | null
          updated_at?: string
          visual_id?: string | null
        }
        Update: {
          api_provider?: string
          created_at?: string
          error_message?: string | null
          estimated_cost?: number | null
          generation_time_ms?: number | null
          id?: string
          slide_id?: string | null
          story_id?: string | null
          style_reference_used?: boolean | null
          success?: boolean
          test_id?: string | null
          updated_at?: string
          visual_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "image_generation_tests_visual_id_fkey"
            columns: ["visual_id"]
            isOneToOne: false
            referencedRelation: "visuals"
            referencedColumns: ["id"]
          },
        ]
      }
      job_runs: {
        Row: {
          attempts: number | null
          completed_at: string | null
          created_at: string | null
          error_message: string | null
          id: string
          idempotency_key: string | null
          input_data: Json | null
          job_type: string
          max_attempts: number | null
          output_data: Json | null
          scheduled_at: string | null
          started_at: string | null
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number | null
          completed_at?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          idempotency_key?: string | null
          input_data?: Json | null
          job_type: string
          max_attempts?: number | null
          output_data?: Json | null
          scheduled_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          attempts?: number | null
          completed_at?: string | null
          created_at?: string | null
          error_message?: string | null
          id?: string
          idempotency_key?: string | null
          input_data?: Json | null
          job_type?: string
          max_attempts?: number | null
          output_data?: Json | null
          scheduled_at?: string | null
          started_at?: string | null
          status?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      keyword_analytics: {
        Row: {
          created_at: string | null
          id: string
          keyword: string
          success_metrics: Json | null
          topic_type: string
          updated_at: string | null
          usage_count: number | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          keyword: string
          success_metrics?: Json | null
          topic_type: string
          updated_at?: string | null
          usage_count?: number | null
        }
        Update: {
          created_at?: string | null
          id?: string
          keyword?: string
          success_metrics?: Json | null
          topic_type?: string
          updated_at?: string | null
          usage_count?: number | null
        }
        Relationships: []
      }
      manual_gathers: {
        Row: {
          created_at: string
          finished_at: string | null
          requested_at: string
          requested_by: string | null
          source_id: string | null
          source_kind: string
          started_at: string | null
          status: string
          stories_found: number | null
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          requested_at?: string
          requested_by?: string | null
          source_id?: string | null
          source_kind?: string
          started_at?: string | null
          status?: string
          stories_found?: number | null
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          requested_at?: string
          requested_by?: string | null
          source_id?: string | null
          source_kind?: string
          started_at?: string | null
          status?: string
          stories_found?: number | null
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_gathers_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_gathers_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      mcp_entitlements: {
        Row: {
          created_at: string
          granted_by: string | null
          notes: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          granted_by?: string | null
          notes?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          granted_by?: string | null
          notes?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      mcp_studio_grants: {
        Row: {
          approved_at: string
          client_id: string
          client_name: string | null
          user_id: string
          version: number
        }
        ComputedFields: never
        Insert: {
          approved_at?: string
          client_id: string
          client_name?: string | null
          user_id: string
          version?: number
        }
        Update: {
          approved_at?: string
          client_id?: string
          client_name?: string | null
          user_id?: string
          version?: number
        }
        Relationships: []
      }
      newsletter_signup_rate_limits: {
        Row: {
          created_at: string | null
          email_hash: string
          id: string
          ip_hash: string
          signup_count: number | null
          updated_at: string | null
          window_duration: string | null
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email_hash: string
          id?: string
          ip_hash: string
          signup_count?: number | null
          updated_at?: string | null
          window_duration?: string | null
          window_start?: string | null
        }
        Update: {
          created_at?: string | null
          email_hash?: string
          id?: string
          ip_hash?: string
          signup_count?: number | null
          updated_at?: string | null
          window_duration?: string | null
          window_start?: string | null
        }
        Relationships: []
      }
      parliamentary_mentions: {
        Row: {
          aye_count: number | null
          bill_description: string | null
          bill_stage: string | null
          constituency: string | null
          created_at: string | null
          debate_date: string | null
          debate_excerpt: string | null
          debate_title: string | null
          hansard_url: string | null
          id: string
          import_metadata: Json | null
          is_major_vote: boolean | null
          is_rebellion: boolean | null
          is_weekly_roundup: boolean | null
          landmark_mentioned: string | null
          local_impact_summary: string | null
          mention_type: string
          mp_name: string | null
          national_relevance_score: number | null
          no_count: number | null
          party: string | null
          party_whip_vote: string | null
          region_mentioned: string | null
          relevance_score: number | null
          source_api: string | null
          story_id: string | null
          topic_id: string
          updated_at: string | null
          vote_category: string | null
          vote_context: string | null
          vote_date: string | null
          vote_direction: string | null
          vote_outcome: string | null
          vote_title: string | null
          vote_url: string | null
          week_start_date: string | null
        }
        ComputedFields: never
        Insert: {
          aye_count?: number | null
          bill_description?: string | null
          bill_stage?: string | null
          constituency?: string | null
          created_at?: string | null
          debate_date?: string | null
          debate_excerpt?: string | null
          debate_title?: string | null
          hansard_url?: string | null
          id?: string
          import_metadata?: Json | null
          is_major_vote?: boolean | null
          is_rebellion?: boolean | null
          is_weekly_roundup?: boolean | null
          landmark_mentioned?: string | null
          local_impact_summary?: string | null
          mention_type: string
          mp_name?: string | null
          national_relevance_score?: number | null
          no_count?: number | null
          party?: string | null
          party_whip_vote?: string | null
          region_mentioned?: string | null
          relevance_score?: number | null
          source_api?: string | null
          story_id?: string | null
          topic_id: string
          updated_at?: string | null
          vote_category?: string | null
          vote_context?: string | null
          vote_date?: string | null
          vote_direction?: string | null
          vote_outcome?: string | null
          vote_title?: string | null
          vote_url?: string | null
          week_start_date?: string | null
        }
        Update: {
          aye_count?: number | null
          bill_description?: string | null
          bill_stage?: string | null
          constituency?: string | null
          created_at?: string | null
          debate_date?: string | null
          debate_excerpt?: string | null
          debate_title?: string | null
          hansard_url?: string | null
          id?: string
          import_metadata?: Json | null
          is_major_vote?: boolean | null
          is_rebellion?: boolean | null
          is_weekly_roundup?: boolean | null
          landmark_mentioned?: string | null
          local_impact_summary?: string | null
          mention_type?: string
          mp_name?: string | null
          national_relevance_score?: number | null
          no_count?: number | null
          party?: string | null
          party_whip_vote?: string | null
          region_mentioned?: string | null
          relevance_score?: number | null
          source_api?: string | null
          story_id?: string | null
          topic_id?: string
          updated_at?: string | null
          vote_category?: string | null
          vote_context?: string | null
          vote_date?: string | null
          vote_direction?: string | null
          vote_outcome?: string | null
          vote_title?: string | null
          vote_url?: string | null
          week_start_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "parliamentary_mentions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          caption: string | null
          created_at: string
          hashtags: Json | null
          id: string
          platform: string
          published_at: string | null
          scheduled_at: string | null
          source_attribution: string | null
          status: string
          story_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          created_at?: string
          hashtags?: Json | null
          id?: string
          platform: string
          published_at?: string | null
          scheduled_at?: string | null
          source_attribution?: string | null
          status?: string
          story_id: string
          updated_at?: string
        }
        Update: {
          caption?: string | null
          created_at?: string
          hashtags?: Json | null
          id?: string
          platform?: string
          published_at?: string | null
          scheduled_at?: string | null
          source_attribution?: string | null
          status?: string
          story_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "posts_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      prompt_templates: {
        Row: {
          audience_expertise:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          category: string
          created_at: string | null
          id: string
          is_active: boolean | null
          prompt_content: string
          slide_type: string | null
          template_name: string
          tone_type: Database["public"]["Enums"]["tone_type"] | null
          updated_at: string | null
          variables: Json | null
          version: number
        }
        ComputedFields: never
        Insert: {
          audience_expertise?:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          category: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          prompt_content: string
          slide_type?: string | null
          template_name: string
          tone_type?: Database["public"]["Enums"]["tone_type"] | null
          updated_at?: string | null
          variables?: Json | null
          version?: number
        }
        Update: {
          audience_expertise?:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          category?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          prompt_content?: string
          slide_type?: string | null
          template_name?: string
          tone_type?: Database["public"]["Enums"]["tone_type"] | null
          updated_at?: string | null
          variables?: Json | null
          version?: number
        }
        Relationships: []
      }
      push_sends: {
        Row: {
          claimed_at: string
          delivered: number
          devices: number
          failed: number
          finished_at: string | null
          gone: number
          id: string
          notification_type: string
          roundup_id: string
          statuses: NonNullable<Json>
          stopped: boolean
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          claimed_at?: string
          delivered?: number
          devices?: number
          failed?: number
          finished_at?: string | null
          gone?: number
          id?: string
          notification_type: string
          roundup_id: string
          statuses?: NonNullable<Json>
          stopped?: boolean
          topic_id: string
        }
        Update: {
          claimed_at?: string
          delivered?: number
          devices?: number
          failed?: number
          finished_at?: string | null
          gone?: number
          id?: string
          notification_type?: string
          roundup_id?: string
          statuses?: NonNullable<Json>
          stopped?: boolean
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "push_sends_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "push_sends_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      quality_reports: {
        Row: {
          analysis_data: Json | null
          brand_safety_issues: Json | null
          brand_safety_score: number
          compliance_data: Json | null
          content_quality_score: number
          created_at: string
          id: string
          overall_score: number
          recommendations: Json | null
          regional_relevance_score: number
          story_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          analysis_data?: Json | null
          brand_safety_issues?: Json | null
          brand_safety_score?: number
          compliance_data?: Json | null
          content_quality_score?: number
          created_at?: string
          id?: string
          overall_score?: number
          recommendations?: Json | null
          regional_relevance_score?: number
          story_id: string
          updated_at?: string
        }
        Update: {
          analysis_data?: Json | null
          brand_safety_issues?: Json | null
          brand_safety_score?: number
          compliance_data?: Json | null
          content_quality_score?: number
          created_at?: string
          id?: string
          overall_score?: number
          recommendations?: Json | null
          regional_relevance_score?: number
          story_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      queue_alert_log: {
        Row: {
          alert_key: string
          created_at: string
          id: string
          job_id: string | null
          last_notified_at: string
        }
        ComputedFields: never
        Insert: {
          alert_key: string
          created_at?: string
          id?: string
          job_id?: string | null
          last_notified_at?: string
        }
        Update: {
          alert_key?: string
          created_at?: string
          id?: string
          job_id?: string | null
          last_notified_at?: string
        }
        Relationships: []
      }
      quiz_questions: {
        Row: {
          category: string | null
          correct_option: string
          correct_responses: number | null
          created_at: string | null
          difficulty: string | null
          explanation: string | null
          id: string
          is_published: boolean | null
          option_distribution: Json | null
          options: NonNullable<Json>
          question_text: string
          source_story_id: string | null
          topic_id: string
          total_responses: number | null
          updated_at: string | null
          valid_until: string
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          correct_option: string
          correct_responses?: number | null
          created_at?: string | null
          difficulty?: string | null
          explanation?: string | null
          id?: string
          is_published?: boolean | null
          option_distribution?: Json | null
          options: NonNullable<Json>
          question_text: string
          source_story_id?: string | null
          topic_id: string
          total_responses?: number | null
          updated_at?: string | null
          valid_until: string
        }
        Update: {
          category?: string | null
          correct_option?: string
          correct_responses?: number | null
          created_at?: string | null
          difficulty?: string | null
          explanation?: string | null
          id?: string
          is_published?: boolean | null
          option_distribution?: Json | null
          options?: NonNullable<Json>
          question_text?: string
          source_story_id?: string | null
          topic_id?: string
          total_responses?: number | null
          updated_at?: string | null
          valid_until?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_questions_source_story_id_fkey"
            columns: ["source_story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_questions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quiz_questions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_responses: {
        Row: {
          created_at: string | null
          id: string
          is_correct: boolean
          question_id: string
          response_time_ms: number | null
          selected_option: string
          user_id: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          is_correct: boolean
          question_id: string
          response_time_ms?: number | null
          selected_option: string
          user_id?: string | null
          visitor_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          is_correct?: boolean
          question_id?: string
          response_time_ms?: number | null
          selected_option?: string
          user_id?: string | null
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "quiz_responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "quiz_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      rate_limits: {
        Row: {
          created_at: string
          endpoint: string
          id: string
          max_requests: number
          requests: number
          user_id: string | null
          window_duration: string
          window_start: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          endpoint: string
          id?: string
          max_requests?: number
          requests?: number
          user_id?: string | null
          window_duration?: string
          window_start?: string
        }
        Update: {
          created_at?: string
          endpoint?: string
          id?: string
          max_requests?: number
          requests?: number
          user_id?: string | null
          window_duration?: string
          window_start?: string
        }
        Relationships: []
      }
      reader_profiles: {
        Row: {
          created_at: string
          display_name: string | null
          email: string
          id: string
          last_active_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          display_name?: string | null
          email: string
          id?: string
          last_active_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          display_name?: string | null
          email?: string
          id?: string
          last_active_at?: string
          user_id?: string
        }
        Relationships: []
      }
      request_logs: {
        Row: {
          created_at: string
          duration_ms: number | null
          endpoint: string
          error_message: string | null
          id: string
          metadata: Json | null
          method: string
          request_id: string
          status_code: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          duration_ms?: number | null
          endpoint: string
          error_message?: string | null
          id?: string
          metadata?: Json | null
          method: string
          request_id: string
          status_code?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          duration_ms?: number | null
          endpoint?: string
          error_message?: string | null
          id?: string
          metadata?: Json | null
          method?: string
          request_id?: string
          status_code?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      saved_filters: {
        Row: {
          created_at: string
          description: string | null
          filters: NonNullable<Json>
          id: string
          is_public: boolean | null
          name: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          filters?: NonNullable<Json>
          id?: string
          is_public?: boolean | null
          name: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          description?: string | null
          filters?: NonNullable<Json>
          id?: string
          is_public?: boolean | null
          name?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      scheduler_settings: {
        Row: {
          created_at: string | null
          created_by: string | null
          description: string | null
          id: string
          setting_key: string
          setting_value: NonNullable<Json>
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          setting_key: string
          setting_value?: NonNullable<Json>
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          created_by?: string | null
          description?: string | null
          id?: string
          setting_key?: string
          setting_value?: NonNullable<Json>
          updated_at?: string | null
        }
        Relationships: []
      }
      scrape_jobs: {
        Row: {
          completed_at: string | null
          created_at: string
          error_message: string | null
          id: string
          job_type: string
          max_retries: number
          result_data: Json | null
          retry_count: number
          schedule_id: string
          source_id: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          job_type?: string
          max_retries?: number
          result_data?: Json | null
          retry_count?: number
          schedule_id: string
          source_id: string
          started_at?: string | null
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          error_message?: string | null
          id?: string
          job_type?: string
          max_retries?: number
          result_data?: Json | null
          retry_count?: number
          schedule_id?: string
          source_id?: string
          started_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_scrape_jobs_schedule_id"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "scrape_schedules"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_scrape_jobs_source_id"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_scrape_jobs_source_id"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
        ]
      }
      scrape_runs: {
        Row: {
          ai_pages_used: number
          articles_stored: number
          created_at: string
          error_code: string | null
          error_detail: string | null
          finished_at: string | null
          id: string
          method: string | null
          methods_tried: string[]
          not_modified: boolean
          rejections: NonNullable<Json>
          source_id: string | null
          started_at: string
          topic_id: string | null
          updated_at: string
          urls_discovered: number
          urls_new: number
        }
        ComputedFields: never
        Insert: {
          ai_pages_used?: number
          articles_stored?: number
          created_at?: string
          error_code?: string | null
          error_detail?: string | null
          finished_at?: string | null
          id?: string
          method?: string | null
          methods_tried?: string[]
          not_modified?: boolean
          rejections?: NonNullable<Json>
          source_id?: string | null
          started_at?: string
          topic_id?: string | null
          updated_at?: string
          urls_discovered?: number
          urls_new?: number
        }
        Update: {
          ai_pages_used?: number
          articles_stored?: number
          created_at?: string
          error_code?: string | null
          error_detail?: string | null
          finished_at?: string | null
          id?: string
          method?: string | null
          methods_tried?: string[]
          not_modified?: boolean
          rejections?: NonNullable<Json>
          source_id?: string | null
          started_at?: string
          topic_id?: string | null
          updated_at?: string
          urls_discovered?: number
          urls_new?: number
        }
        Relationships: []
      }
      scrape_schedules: {
        Row: {
          created_at: string
          frequency_hours: number
          id: string
          is_active: boolean
          last_run_at: string | null
          next_run_at: string
          run_count: number
          schedule_type: string
          source_id: string
          success_rate: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          frequency_hours?: number
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          next_run_at?: string
          run_count?: number
          schedule_type?: string
          source_id: string
          success_rate?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          frequency_hours?: number
          id?: string
          is_active?: boolean
          last_run_at?: string | null
          next_run_at?: string
          run_count?: number
          schedule_type?: string
          source_id?: string
          success_rate?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_scrape_schedules_source_id"
            columns: ["source_id"]
            isOneToOne: true
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fk_scrape_schedules_source_id"
            columns: ["source_id"]
            isOneToOne: true
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
        ]
      }
      scraped_urls_history: {
        Row: {
          created_at: string
          first_scraped_at: string
          id: string
          last_seen_at: string
          source_id: string | null
          status: string | null
          topic_id: string | null
          url: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          first_scraped_at?: string
          id?: string
          last_seen_at?: string
          source_id?: string | null
          status?: string | null
          topic_id?: string | null
          url: string
        }
        Update: {
          created_at?: string
          first_scraped_at?: string
          id?: string
          last_seen_at?: string
          source_id?: string | null
          status?: string | null
          topic_id?: string | null
          url?: string
        }
        Relationships: []
      }
      scraper_domain_profiles: {
        Row: {
          created_at: string
          domain_key: string
          id: string
          profile: NonNullable<Json>
          tenant_id: string | null
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          domain_key: string
          id?: string
          profile?: NonNullable<Json>
          tenant_id?: string | null
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          domain_key?: string
          id?: string
          profile?: NonNullable<Json>
          tenant_id?: string | null
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "scraper_domain_profiles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scraper_domain_profiles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      scraping_automation: {
        Row: {
          created_at: string | null
          failure_count: number | null
          id: string
          is_active: boolean | null
          last_error: string | null
          last_scraped_at: string | null
          next_scrape_at: string | null
          scrape_frequency_hours: number | null
          source_url: string
          success_count: number | null
          topic_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          failure_count?: number | null
          id?: string
          is_active?: boolean | null
          last_error?: string | null
          last_scraped_at?: string | null
          next_scrape_at?: string | null
          scrape_frequency_hours?: number | null
          source_url: string
          success_count?: number | null
          topic_id?: string | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          failure_count?: number | null
          id?: string
          is_active?: boolean | null
          last_error?: string | null
          last_scraped_at?: string | null
          next_scrape_at?: string | null
          scrape_frequency_hours?: number | null
          source_url?: string
          success_count?: number | null
          topic_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "scraping_automation_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "scraping_automation_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      search_daily: {
        Row: {
          avg_position: number | null
          clicks: number
          created_at: string
          day: string
          id: string
          impressions: number
          page_path: string
          story_id: string | null
          top_query: string | null
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avg_position?: number | null
          clicks?: number
          created_at?: string
          day: string
          id?: string
          impressions?: number
          page_path: string
          story_id?: string | null
          top_query?: string | null
          topic_id: string
          updated_at?: string
        }
        Update: {
          avg_position?: number | null
          clicks?: number
          created_at?: string
          day?: string
          id?: string
          impressions?: number
          page_path?: string
          story_id?: string | null
          top_query?: string | null
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_daily_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "search_daily_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      search_queries: {
        Row: {
          created_at: string
          execution_time_ms: number | null
          filters: Json | null
          id: string
          query_text: string
          results_count: number | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          execution_time_ms?: number | null
          filters?: Json | null
          id?: string
          query_text: string
          results_count?: number | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          execution_time_ms?: number | null
          filters?: Json | null
          id?: string
          query_text?: string
          results_count?: number | null
          user_id?: string | null
        }
        Relationships: []
      }
      sentiment_cards: {
        Row: {
          analysis_date: string
          card_category: string | null
          card_type: string | null
          card_version: number | null
          comparison_keyword_ids: string[] | null
          confidence_score: number | null
          content: NonNullable<Json>
          content_fingerprint: string | null
          created_at: string | null
          data_window_end: string | null
          data_window_start: string | null
          display_count: number | null
          id: string
          is_published: boolean | null
          is_visible: boolean | null
          keyword_phrase: string
          last_shown_at: string | null
          needs_review: boolean | null
          previous_sentiment_score: number | null
          sentiment_direction: string | null
          sentiment_score: number | null
          slides: Json | null
          sources: NonNullable<Json>
          topic_id: string | null
          update_reason: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_date?: string
          card_category?: string | null
          card_type?: string | null
          card_version?: number | null
          comparison_keyword_ids?: string[] | null
          confidence_score?: number | null
          content?: NonNullable<Json>
          content_fingerprint?: string | null
          created_at?: string | null
          data_window_end?: string | null
          data_window_start?: string | null
          display_count?: number | null
          id?: string
          is_published?: boolean | null
          is_visible?: boolean | null
          keyword_phrase: string
          last_shown_at?: string | null
          needs_review?: boolean | null
          previous_sentiment_score?: number | null
          sentiment_direction?: string | null
          sentiment_score?: number | null
          slides?: Json | null
          sources?: NonNullable<Json>
          topic_id?: string | null
          update_reason?: string | null
          updated_at?: string | null
        }
        Update: {
          analysis_date?: string
          card_category?: string | null
          card_type?: string | null
          card_version?: number | null
          comparison_keyword_ids?: string[] | null
          confidence_score?: number | null
          content?: NonNullable<Json>
          content_fingerprint?: string | null
          created_at?: string | null
          data_window_end?: string | null
          data_window_start?: string | null
          display_count?: number | null
          id?: string
          is_published?: boolean | null
          is_visible?: boolean | null
          keyword_phrase?: string
          last_shown_at?: string | null
          needs_review?: boolean | null
          previous_sentiment_score?: number | null
          sentiment_direction?: string | null
          sentiment_score?: number | null
          slides?: Json | null
          sources?: NonNullable<Json>
          topic_id?: string | null
          update_reason?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sentiment_cards_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sentiment_cards_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      sentiment_keyword_history: {
        Row: {
          created_at: string
          id: string
          keyword_phrase: string
          negative_mentions: number
          neutral_mentions: number
          positive_mentions: number
          sentiment_direction: string | null
          sentiment_ratio: number | null
          source_count: number
          topic_id: string
          total_mentions: number
          week_start_date: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          keyword_phrase: string
          negative_mentions?: number
          neutral_mentions?: number
          positive_mentions?: number
          sentiment_direction?: string | null
          sentiment_ratio?: number | null
          source_count?: number
          topic_id: string
          total_mentions?: number
          week_start_date: string
        }
        Update: {
          created_at?: string
          id?: string
          keyword_phrase?: string
          negative_mentions?: number
          neutral_mentions?: number
          positive_mentions?: number
          sentiment_direction?: string | null
          sentiment_ratio?: number | null
          source_count?: number
          topic_id?: string
          total_mentions?: number
          week_start_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "sentiment_keyword_history_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sentiment_keyword_history_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      sentiment_keyword_tracking: {
        Row: {
          created_at: string | null
          current_trend: string | null
          discarded_at: string | null
          first_seen_at: string | null
          id: string
          keyword_phrase: string
          last_auto_resurface_at: string | null
          last_card_generated_at: string | null
          last_seen_at: string | null
          negative_mentions: number | null
          neutral_mentions: number | null
          next_card_due_at: string | null
          positive_mentions: number | null
          published_at: string | null
          review_due_at: string | null
          sentiment_direction: string | null
          sentiment_ratio: number | null
          source_count: number | null
          source_urls: string[] | null
          status: string | null
          topic_id: string
          total_cards_generated: number | null
          total_mentions: number | null
          tracked_for_cards: boolean | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          current_trend?: string | null
          discarded_at?: string | null
          first_seen_at?: string | null
          id?: string
          keyword_phrase: string
          last_auto_resurface_at?: string | null
          last_card_generated_at?: string | null
          last_seen_at?: string | null
          negative_mentions?: number | null
          neutral_mentions?: number | null
          next_card_due_at?: string | null
          positive_mentions?: number | null
          published_at?: string | null
          review_due_at?: string | null
          sentiment_direction?: string | null
          sentiment_ratio?: number | null
          source_count?: number | null
          source_urls?: string[] | null
          status?: string | null
          topic_id: string
          total_cards_generated?: number | null
          total_mentions?: number | null
          tracked_for_cards?: boolean | null
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          current_trend?: string | null
          discarded_at?: string | null
          first_seen_at?: string | null
          id?: string
          keyword_phrase?: string
          last_auto_resurface_at?: string | null
          last_card_generated_at?: string | null
          last_seen_at?: string | null
          negative_mentions?: number | null
          neutral_mentions?: number | null
          next_card_due_at?: string | null
          positive_mentions?: number | null
          published_at?: string | null
          review_due_at?: string | null
          sentiment_direction?: string | null
          sentiment_ratio?: number | null
          source_count?: number | null
          source_urls?: string[] | null
          status?: string | null
          topic_id?: string
          total_cards_generated?: number | null
          total_mentions?: number | null
          tracked_for_cards?: boolean | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sentiment_keyword_tracking_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sentiment_keyword_tracking_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      shared_article_content: {
        Row: {
          author: string | null
          body: string | null
          canonical_url: string | null
          content_checksum: string | null
          created_at: string
          id: string
          image_credit: string | null
          image_url: string | null
          language: string | null
          last_seen_at: string
          normalized_url: string
          published_at: string | null
          source_domain: string | null
          title: string
          updated_at: string
          url: string
          word_count: number | null
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          body?: string | null
          canonical_url?: string | null
          content_checksum?: never
          created_at?: string
          id?: string
          image_credit?: string | null
          image_url?: string | null
          language?: string | null
          last_seen_at?: string
          normalized_url: string
          published_at?: string | null
          source_domain?: string | null
          title: string
          updated_at?: string
          url: string
          word_count?: number | null
        }
        Update: {
          author?: string | null
          body?: string | null
          canonical_url?: string | null
          content_checksum?: never
          created_at?: string
          id?: string
          image_credit?: string | null
          image_url?: string | null
          language?: string | null
          last_seen_at?: string
          normalized_url?: string
          published_at?: string | null
          source_domain?: string | null
          title?: string
          updated_at?: string
          url?: string
          word_count?: number | null
        }
        Relationships: []
      }
      short_links: {
        Row: {
          click_count: number
          code: string
          created_at: string
          id: string
          target_url: string
        }
        ComputedFields: never
        Insert: {
          click_count?: number
          code: string
          created_at?: string
          id?: string
          target_url: string
        }
        Update: {
          click_count?: number
          code?: string
          created_at?: string
          id?: string
          target_url?: string
        }
        Relationships: []
      }
      site_visits: {
        Row: {
          country_code: string | null
          created_at: string | null
          id: string
          is_internal: boolean
          page_path: string
          page_type: string
          referrer: string | null
          topic_id: string | null
          user_agent: string | null
          visit_date: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          country_code?: string | null
          created_at?: string | null
          id?: string
          is_internal?: boolean
          page_path: string
          page_type: string
          referrer?: string | null
          topic_id?: string | null
          user_agent?: string | null
          visit_date?: string
          visitor_id: string
        }
        Update: {
          country_code?: string | null
          created_at?: string | null
          id?: string
          is_internal?: boolean
          page_path?: string
          page_type?: string
          referrer?: string | null
          topic_id?: string | null
          user_agent?: string | null
          visit_date?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "site_visits_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "site_visits_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      slides: {
        Row: {
          alt_text: string | null
          content: string
          created_at: string
          id: string
          links: Json | null
          slide_number: number
          story_id: string
          updated_at: string
          visual_prompt: string | null
          word_count: number
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          content: string
          created_at?: string
          id?: string
          links?: Json | null
          slide_number: number
          story_id: string
          updated_at?: string
          visual_prompt?: string | null
          word_count?: number
        }
        Update: {
          alt_text?: string | null
          content?: string
          created_at?: string
          id?: string
          links?: Json | null
          slide_number?: number
          story_id?: string
          updated_at?: string
          visual_prompt?: string | null
          word_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "slides_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      social_items: {
        Row: {
          account_handle: string | null
          account_id: string
          account_name: string
          created_at: string
          decided_at: string | null
          external_id: string
          id: string
          linked_url: string | null
          platform: string
          published_at: string
          refreshed_at: string
          report_count: number
          reported_at: string | null
          source_id: string
          status: string
          tags: string[]
          thumbnail_url: string | null
          title: string
          topic_id: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          account_handle?: string | null
          account_id: string
          account_name: string
          created_at?: string
          decided_at?: string | null
          external_id: string
          id?: string
          linked_url?: string | null
          platform: string
          published_at: string
          refreshed_at?: string
          report_count?: number
          reported_at?: string | null
          source_id: string
          status?: string
          tags?: string[]
          thumbnail_url?: string | null
          title: string
          topic_id: string
          updated_at?: string
          url: string
        }
        Update: {
          account_handle?: string | null
          account_id?: string
          account_name?: string
          created_at?: string
          decided_at?: string | null
          external_id?: string
          id?: string
          linked_url?: string | null
          platform?: string
          published_at?: string
          refreshed_at?: string
          report_count?: number
          reported_at?: string | null
          source_id?: string
          status?: string
          tags?: string[]
          thumbnail_url?: string | null
          title?: string
          topic_id?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "social_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_items_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_items_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      social_links: {
        Row: {
          added_at: string
          added_by: string | null
          created_at: string
          external_id: string
          headline: string
          id: string
          kind: string
          last_checked_at: string | null
          platform: string
          posted_by: string
          report_count: number
          reported_at: string | null
          show_until: string
          status: string
          topic_id: string
          updated_at: string
          url: string
          yt_thumbnail_url: string | null
          yt_title: string | null
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          added_by?: string | null
          created_at?: string
          external_id: string
          headline: string
          id?: string
          kind?: string
          last_checked_at?: string | null
          platform: string
          posted_by: string
          report_count?: number
          reported_at?: string | null
          show_until: string
          status?: string
          topic_id: string
          updated_at?: string
          url: string
          yt_thumbnail_url?: string | null
          yt_title?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          created_at?: string
          external_id?: string
          headline?: string
          id?: string
          kind?: string
          last_checked_at?: string | null
          platform?: string
          posted_by?: string
          report_count?: number
          reported_at?: string | null
          show_until?: string
          status?: string
          topic_id?: string
          updated_at?: string
          url?: string
          yt_thumbnail_url?: string | null
          yt_title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "social_links_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_links_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      social_sources: {
        Row: {
          account_id: string
          account_name: string
          added_by: string | null
          created_at: string
          failed_reads: number
          handle: string | null
          id: string
          is_active: boolean
          last_checked_at: string | null
          last_error: string | null
          last_new_at: string | null
          next_check_after: string | null
          platform: string
          quiet_reads: number
          topic_id: string
          updated_at: string
          url: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          account_name: string
          added_by?: string | null
          created_at?: string
          failed_reads?: number
          handle?: string | null
          id?: string
          is_active?: boolean
          last_checked_at?: string | null
          last_error?: string | null
          last_new_at?: string | null
          next_check_after?: string | null
          platform: string
          quiet_reads?: number
          topic_id: string
          updated_at?: string
          url: string
        }
        Update: {
          account_id?: string
          account_name?: string
          added_by?: string | null
          created_at?: string
          failed_reads?: number
          handle?: string | null
          id?: string
          is_active?: boolean
          last_checked_at?: string | null
          last_error?: string | null
          last_new_at?: string | null
          next_check_after?: string | null
          platform?: string
          quiet_reads?: number
          topic_id?: string
          updated_at?: string
          url?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      social_suggestions: {
        Row: {
          created_at: string
          dismissed: string[]
          fetched_at: string | null
          platform: string
          results: NonNullable<Json>
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          dismissed?: string[]
          fetched_at?: string | null
          platform?: string
          results?: NonNullable<Json>
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          dismissed?: string[]
          fetched_at?: string | null
          platform?: string
          results?: NonNullable<Json>
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "social_suggestions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "social_suggestions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      source_attributions: {
        Row: {
          article_id: string
          created_at: string
          detected_domain: string
          extracted_publication: string
          id: string
          is_valid: boolean | null
          manual_override_by: string | null
          override_reason: string | null
          source_url: string
          updated_at: string
          validation_status: string
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          detected_domain: string
          extracted_publication: string
          id?: string
          is_valid?: boolean | null
          manual_override_by?: string | null
          override_reason?: string | null
          source_url: string
          updated_at?: string
          validation_status?: string
        }
        Update: {
          article_id?: string
          created_at?: string
          detected_domain?: string
          extracted_publication?: string
          id?: string
          is_valid?: boolean | null
          manual_override_by?: string | null
          override_reason?: string | null
          source_url?: string
          updated_at?: string
          validation_status?: string
        }
        Relationships: []
      }
      source_heal_attempts: {
        Row: {
          created_at: string
          firecrawl_used: boolean
          found: number
          id: string
          method: string | null
          rss_url: string | null
          source_id: string | null
          source_url: string
          status: string
          topic_id: string
          tried: string[]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          firecrawl_used?: boolean
          found?: number
          id?: string
          method?: string | null
          rss_url?: string | null
          source_id?: string | null
          source_url: string
          status?: string
          topic_id: string
          tried?: string[]
          updated_at?: string
        }
        Update: {
          created_at?: string
          firecrawl_used?: boolean
          found?: number
          id?: string
          method?: string | null
          rss_url?: string | null
          source_id?: string | null
          source_url?: string
          status?: string
          topic_id?: string
          tried?: string[]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_heal_attempts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_heal_attempts_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_heal_attempts_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_heal_attempts_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      source_health_alerts_sent: {
        Row: {
          first_sent_at: string
          item_key: string
          last_seen_at: string
        }
        ComputedFields: never
        Insert: {
          first_sent_at?: string
          item_key: string
          last_seen_at?: string
        }
        Update: {
          first_sent_at?: string
          item_key?: string
          last_seen_at?: string
        }
        Relationships: []
      }
      source_health_checks: {
        Row: {
          arrivals_24h: number | null
          articles_last_window: number
          broken_kind: string | null
          canonical_domain: string | null
          checked_at: string
          created_at: string
          feed_name: string | null
          id: string
          last_arrival_at: string | null
          normal_gap_days: number | null
          reason_code: string
          reason_detail: string | null
          source_id: string
          source_kind: string
          source_name: string
          status: string
          topic_id: string | null
          updated_at: string
          window_days: number
        }
        ComputedFields: never
        Insert: {
          arrivals_24h?: number | null
          articles_last_window?: number
          broken_kind?: string | null
          canonical_domain?: string | null
          checked_at?: string
          created_at?: string
          feed_name?: string | null
          id?: string
          last_arrival_at?: string | null
          normal_gap_days?: number | null
          reason_code?: string
          reason_detail?: string | null
          source_id: string
          source_kind?: string
          source_name: string
          status?: string
          topic_id?: string | null
          updated_at?: string
          window_days?: number
        }
        Update: {
          arrivals_24h?: number | null
          articles_last_window?: number
          broken_kind?: string | null
          canonical_domain?: string | null
          checked_at?: string
          created_at?: string
          feed_name?: string | null
          id?: string
          last_arrival_at?: string | null
          normal_gap_days?: number | null
          reason_code?: string
          reason_detail?: string | null
          source_id?: string
          source_kind?: string
          source_name?: string
          status?: string
          topic_id?: string | null
          updated_at?: string
          window_days?: number
        }
        Relationships: []
      }
      source_health_runs: {
        Row: {
          archived_sources: number
          broken_curatr: number
          broken_site: number
          checked_at: string
          customer_feeds_below: number
          email_kind: string | null
          emailed: boolean
          healthy: number
          id: string
          quiet: number
        }
        ComputedFields: never
        Insert: {
          archived_sources?: number
          broken_curatr?: number
          broken_site?: number
          checked_at?: string
          customer_feeds_below?: number
          email_kind?: string | null
          emailed?: boolean
          healthy?: number
          id?: string
          quiet?: number
        }
        Update: {
          archived_sources?: number
          broken_curatr?: number
          broken_site?: number
          checked_at?: string
          customer_feeds_below?: number
          email_kind?: string | null
          emailed?: boolean
          healthy?: number
          id?: string
          quiet?: number
        }
        Relationships: []
      }
      source_page_reads: {
        Row: {
          outcome: string
          read_at: string
          source_id: string | null
          topic_id: string
          tries: number
          url: string
        }
        ComputedFields: never
        Insert: {
          outcome: string
          read_at?: string
          source_id?: string | null
          topic_id: string
          tries?: number
          url: string
        }
        Update: {
          outcome?: string
          read_at?: string
          source_id?: string | null
          topic_id?: string
          tries?: number
          url?: string
        }
        Relationships: []
      }
      source_status_audit: {
        Row: {
          change_reason: string | null
          changed_at: string
          changed_by: string | null
          id: string
          metadata: Json | null
          new_status: boolean
          old_status: boolean | null
          source_id: string
        }
        ComputedFields: never
        Insert: {
          change_reason?: string | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          metadata?: Json | null
          new_status: boolean
          old_status?: boolean | null
          source_id: string
        }
        Update: {
          change_reason?: string | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          metadata?: Json | null
          new_status?: boolean
          old_status?: boolean | null
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "source_status_audit_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "source_status_audit_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
        ]
      }
      stories: {
        Row: {
          animated_illustration_url: string | null
          animation_generated_at: string | null
          animation_suggestions: string[] | null
          article_id: string | null
          audience_expertise: string | null
          author: string | null
          autopilot_held_at: string | null
          constituency: string | null
          cover_framing: Json | null
          cover_illustration_prompt: string | null
          cover_illustration_url: string | null
          cover_original_url: string | null
          cover_photo_credit: string | null
          cover_share_bytes: number | null
          cover_share_height: number | null
          cover_share_url: string | null
          cover_share_width: number | null
          created_at: string
          drip_queued_at: string | null
          duplicate_of_story_id: string | null
          duplicate_similarity: number | null
          id: string
          illustration_claim_id: string | null
          illustration_claimed_at: string | null
          illustration_gag: Json | null
          illustration_generated_at: string | null
          illustration_regen_count: number
          is_auto_animated: boolean | null
          is_auto_gathered: boolean | null
          is_auto_illustrated: boolean | null
          is_auto_simplified: boolean | null
          is_own: boolean
          is_parliamentary: boolean | null
          is_published: boolean
          last_quality_check: string | null
          mp_name: string | null
          mp_party: string | null
          own_mode: string | null
          pinned_at: string | null
          pinned_until: string | null
          publication_name: string | null
          published_at: string | null
          quality_score: number | null
          scheduled_publish_at: string | null
          selected_cover_id: string | null
          shared_content_id: string | null
          simplified_at: string | null
          skip_auto_illustration: boolean
          slide_type: string | null
          slug: string | null
          status: string
          tags: string[] | null
          title: string
          tone: string | null
          topic_article_id: string | null
          updated_at: string
          writing_style: string | null
        }
        ComputedFields: never
        Insert: {
          animated_illustration_url?: string | null
          animation_generated_at?: string | null
          animation_suggestions?: string[] | null
          article_id?: string | null
          audience_expertise?: string | null
          author?: string | null
          autopilot_held_at?: string | null
          constituency?: string | null
          cover_framing?: Json | null
          cover_illustration_prompt?: string | null
          cover_illustration_url?: string | null
          cover_original_url?: string | null
          cover_photo_credit?: string | null
          cover_share_bytes?: number | null
          cover_share_height?: number | null
          cover_share_url?: string | null
          cover_share_width?: number | null
          created_at?: string
          drip_queued_at?: string | null
          duplicate_of_story_id?: string | null
          duplicate_similarity?: number | null
          id?: string
          illustration_claim_id?: string | null
          illustration_claimed_at?: string | null
          illustration_gag?: Json | null
          illustration_generated_at?: string | null
          illustration_regen_count?: number
          is_auto_animated?: boolean | null
          is_auto_gathered?: boolean | null
          is_auto_illustrated?: boolean | null
          is_auto_simplified?: boolean | null
          is_own?: boolean
          is_parliamentary?: boolean | null
          is_published?: boolean
          last_quality_check?: string | null
          mp_name?: string | null
          mp_party?: string | null
          own_mode?: string | null
          pinned_at?: string | null
          pinned_until?: string | null
          publication_name?: string | null
          published_at?: string | null
          quality_score?: number | null
          scheduled_publish_at?: string | null
          selected_cover_id?: string | null
          shared_content_id?: string | null
          simplified_at?: string | null
          skip_auto_illustration?: boolean
          slide_type?: string | null
          slug?: string | null
          status?: string
          tags?: string[] | null
          title: string
          tone?: string | null
          topic_article_id?: string | null
          updated_at?: string
          writing_style?: string | null
        }
        Update: {
          animated_illustration_url?: string | null
          animation_generated_at?: string | null
          animation_suggestions?: string[] | null
          article_id?: string | null
          audience_expertise?: string | null
          author?: string | null
          autopilot_held_at?: string | null
          constituency?: string | null
          cover_framing?: Json | null
          cover_illustration_prompt?: string | null
          cover_illustration_url?: string | null
          cover_original_url?: string | null
          cover_photo_credit?: string | null
          cover_share_bytes?: number | null
          cover_share_height?: number | null
          cover_share_url?: string | null
          cover_share_width?: number | null
          created_at?: string
          drip_queued_at?: string | null
          duplicate_of_story_id?: string | null
          duplicate_similarity?: number | null
          id?: string
          illustration_claim_id?: string | null
          illustration_claimed_at?: string | null
          illustration_gag?: Json | null
          illustration_generated_at?: string | null
          illustration_regen_count?: number
          is_auto_animated?: boolean | null
          is_auto_gathered?: boolean | null
          is_auto_illustrated?: boolean | null
          is_auto_simplified?: boolean | null
          is_own?: boolean
          is_parliamentary?: boolean | null
          is_published?: boolean
          last_quality_check?: string | null
          mp_name?: string | null
          mp_party?: string | null
          own_mode?: string | null
          pinned_at?: string | null
          pinned_until?: string | null
          publication_name?: string | null
          published_at?: string | null
          quality_score?: number | null
          scheduled_publish_at?: string | null
          selected_cover_id?: string | null
          shared_content_id?: string | null
          simplified_at?: string | null
          skip_auto_illustration?: boolean
          slide_type?: string | null
          slug?: string | null
          status?: string
          tags?: string[] | null
          title?: string
          tone?: string | null
          topic_article_id?: string | null
          updated_at?: string
          writing_style?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "stories_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: true
            referencedRelation: "articles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_duplicate_of_story_id_fkey"
            columns: ["duplicate_of_story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_selected_cover_id_fkey"
            columns: ["selected_cover_id"]
            isOneToOne: false
            referencedRelation: "story_cover_options"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_shared_content_id_fkey"
            columns: ["shared_content_id"]
            isOneToOne: false
            referencedRelation: "shared_article_content"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stories_topic_article_id_fkey"
            columns: ["topic_article_id"]
            isOneToOne: false
            referencedRelation: "topic_articles"
            referencedColumns: ["id"]
          },
        ]
      }
      story_categories: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_active: boolean
          name: string
          parent_id: string | null
          slug: string
          sort_order: number
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name: string
          parent_id?: string | null
          slug: string
          sort_order?: number
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_active?: boolean
          name?: string
          parent_id?: string | null
          slug?: string
          sort_order?: number
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_categories_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "story_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_categories_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_categories_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      story_category_assignments: {
        Row: {
          category_id: string
          confidence: number
          created_at: string
          id: string
          model: string | null
          rationale: string | null
          story_id: string
          subcategory_id: string | null
          topic_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          category_id: string
          confidence?: number
          created_at?: string
          id?: string
          model?: string | null
          rationale?: string | null
          story_id: string
          subcategory_id?: string | null
          topic_id?: string | null
          updated_at?: string
        }
        Update: {
          category_id?: string
          confidence?: number
          created_at?: string
          id?: string
          model?: string | null
          rationale?: string | null
          story_id?: string
          subcategory_id?: string | null
          topic_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_category_assignments_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "story_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_category_assignments_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: true
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_category_assignments_subcategory_id_fkey"
            columns: ["subcategory_id"]
            isOneToOne: false
            referencedRelation: "story_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_category_assignments_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_category_assignments_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      story_cover_options: {
        Row: {
          cover_url: string
          created_at: string
          generated_at: string
          generation_prompt: string | null
          id: string
          model_used: string | null
          story_id: string
        }
        ComputedFields: never
        Insert: {
          cover_url: string
          created_at?: string
          generated_at?: string
          generation_prompt?: string | null
          id?: string
          model_used?: string | null
          story_id: string
        }
        Update: {
          cover_url?: string
          created_at?: string
          generated_at?: string
          generation_prompt?: string | null
          id?: string
          model_used?: string | null
          story_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_cover_options_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      story_impressions: {
        Row: {
          created_at: string
          id: string
          impression_date: string
          is_internal: boolean
          last_seen_at: string | null
          max_dwell_ms: number
          paused: boolean
          position: number | null
          story_id: string
          topic_id: string
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          impression_date?: string
          is_internal?: boolean
          last_seen_at?: string | null
          max_dwell_ms?: number
          paused?: boolean
          position?: number | null
          story_id: string
          topic_id: string
          visitor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          impression_date?: string
          is_internal?: boolean
          last_seen_at?: string | null
          max_dwell_ms?: number
          paused?: boolean
          position?: number | null
          story_id?: string
          topic_id?: string
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_impressions_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_impressions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_impressions_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      story_interactions: {
        Row: {
          created_at: string
          id: string
          interaction_type: string
          is_internal: boolean
          referrer: string | null
          share_platform: string | null
          slide_index: number | null
          story_id: string
          topic_id: string
          user_agent: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          interaction_type: string
          is_internal?: boolean
          referrer?: string | null
          share_platform?: string | null
          slide_index?: number | null
          story_id: string
          topic_id: string
          user_agent?: string | null
          visitor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          interaction_type?: string
          is_internal?: boolean
          referrer?: string | null
          share_platform?: string | null
          slide_index?: number | null
          story_id?: string
          topic_id?: string
          user_agent?: string | null
          visitor_id?: string
        }
        Relationships: []
      }
      story_social_content: {
        Row: {
          caption: string | null
          content_type: string
          created_at: string
          hashtags: NonNullable<Json>
          id: string
          metadata: NonNullable<Json>
          platform: string
          story_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          caption?: string | null
          content_type?: string
          created_at?: string
          hashtags?: NonNullable<Json>
          id?: string
          metadata?: NonNullable<Json>
          platform: string
          story_id: string
          updated_at?: string
        }
        Update: {
          caption?: string | null
          content_type?: string
          created_at?: string
          hashtags?: NonNullable<Json>
          id?: string
          metadata?: NonNullable<Json>
          platform?: string
          story_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "story_social_content_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      story_swipes: {
        Row: {
          created_at: string
          id: string
          is_internal: boolean
          is_reaction: boolean | null
          story_id: string
          swipe_type: string
          topic_id: string | null
          user_id: string | null
          visitor_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_internal?: boolean
          is_reaction?: boolean | null
          story_id: string
          swipe_type: string
          topic_id?: string | null
          user_id?: string | null
          visitor_id?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          is_internal?: boolean
          is_reaction?: boolean | null
          story_id?: string
          swipe_type?: string
          topic_id?: string | null
          user_id?: string | null
          visitor_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "story_swipes_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_swipes_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "story_swipes_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriber_scores: {
        Row: {
          best_streak: number
          created_at: string
          email: string
          id: string
          last_played_at: string
          like_count: number
          sessions_played: number
          topic_id: string | null
          total_swipes: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          best_streak?: number
          created_at?: string
          email: string
          id?: string
          last_played_at?: string
          like_count?: number
          sessions_played?: number
          topic_id?: string | null
          total_swipes?: number
          updated_at?: string
        }
        Update: {
          best_streak?: number
          created_at?: string
          email?: string
          id?: string
          last_played_at?: string
          like_count?: number
          sessions_played?: number
          topic_id?: string | null
          total_swipes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriber_scores_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriber_scores_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      subscribers: {
        Row: {
          created_at: string
          current_period_end: string | null
          email: string
          id: string
          plan: string | null
          source: string
          status: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          subscribed: boolean
          updated_at: string
          user_id: string
          voucher_code_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          current_period_end?: string | null
          email: string
          id?: string
          plan?: string | null
          source?: string
          status?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscribed?: boolean
          updated_at?: string
          user_id: string
          voucher_code_id?: string | null
        }
        Update: {
          created_at?: string
          current_period_end?: string | null
          email?: string
          id?: string
          plan?: string | null
          source?: string
          status?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscribed?: boolean
          updated_at?: string
          user_id?: string
          voucher_code_id?: string | null
        }
        Relationships: []
      }
      suggested_keywords: {
        Row: {
          added_at: string | null
          created_at: string
          frequency_count: number | null
          id: string
          is_added: boolean | null
          keyword: string
          relevance_score: number | null
          suggested_at: string
          suggestion_source: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string | null
          created_at?: string
          frequency_count?: number | null
          id?: string
          is_added?: boolean | null
          keyword: string
          relevance_score?: number | null
          suggested_at?: string
          suggestion_source?: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          added_at?: string | null
          created_at?: string
          frequency_count?: number | null
          id?: string
          is_added?: boolean | null
          keyword?: string
          relevance_score?: number | null
          suggested_at?: string
          suggestion_source?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      system_logs: {
        Row: {
          context: Json | null
          created_at: string | null
          function_name: string | null
          id: string
          level: string
          message: string
          request_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          context?: Json | null
          created_at?: string | null
          function_name?: string | null
          id?: string
          level: string
          message: string
          request_id?: string | null
          user_id?: string | null
        }
        Update: {
          context?: Json | null
          created_at?: string | null
          function_name?: string | null
          id?: string
          level?: string
          message?: string
          request_id?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      taxonomy_discovery_runs: {
        Row: {
          created_at: string
          error: string | null
          id: string
          proposal: Json | null
          sample_size: number
          status: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error?: string | null
          id?: string
          proposal?: Json | null
          sample_size?: number
          status?: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          error?: string | null
          id?: string
          proposal?: Json | null
          sample_size?: number
          status?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "taxonomy_discovery_runs_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "taxonomy_discovery_runs_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_articles: {
        Row: {
          content_quality_score: number | null
          created_at: string
          held_at: string | null
          held_reason: string | null
          id: string
          import_metadata: Json | null
          is_own: boolean
          is_snippet: boolean | null
          keyword_matches: string[] | null
          originality_confidence: number | null
          own_mode: string | null
          place_tier: string | null
          processing_status: string
          regional_relevance_score: number | null
          shared_content_id: string
          snippet_reason: string | null
          source_id: string | null
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content_quality_score?: number | null
          created_at?: string
          held_at?: string | null
          held_reason?: string | null
          id?: string
          import_metadata?: Json | null
          is_own?: boolean
          is_snippet?: boolean | null
          keyword_matches?: string[] | null
          originality_confidence?: number | null
          own_mode?: string | null
          place_tier?: string | null
          processing_status?: string
          regional_relevance_score?: number | null
          shared_content_id: string
          snippet_reason?: string | null
          source_id?: string | null
          topic_id: string
          updated_at?: string
        }
        Update: {
          content_quality_score?: number | null
          created_at?: string
          held_at?: string | null
          held_reason?: string | null
          id?: string
          import_metadata?: Json | null
          is_own?: boolean
          is_snippet?: boolean | null
          keyword_matches?: string[] | null
          originality_confidence?: number | null
          own_mode?: string | null
          place_tier?: string | null
          processing_status?: string
          regional_relevance_score?: number | null
          shared_content_id?: string
          snippet_reason?: string | null
          source_id?: string | null
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_articles_shared_content_id_fkey"
            columns: ["shared_content_id"]
            isOneToOne: false
            referencedRelation: "shared_article_content"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_articles_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_articles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_articles_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_automation_settings: {
        Row: {
          auto_illustrate_enabled: boolean | null
          auto_illustrate_in_holiday: boolean | null
          auto_simplify_enabled: boolean | null
          automation_mode: string | null
          created_at: string
          id: string
          illustration_quality_threshold: number | null
          is_active: boolean
          last_run_at: string | null
          next_run_at: string
          quality_threshold: number | null
          scrape_frequency_hours: number
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          auto_illustrate_enabled?: boolean | null
          auto_illustrate_in_holiday?: boolean | null
          auto_simplify_enabled?: boolean | null
          automation_mode?: string | null
          created_at?: string
          id?: string
          illustration_quality_threshold?: number | null
          is_active?: boolean
          last_run_at?: string | null
          next_run_at?: string
          quality_threshold?: number | null
          scrape_frequency_hours?: number
          topic_id: string
          updated_at?: string
        }
        Update: {
          auto_illustrate_enabled?: boolean | null
          auto_illustrate_in_holiday?: boolean | null
          auto_simplify_enabled?: boolean | null
          automation_mode?: string | null
          created_at?: string
          id?: string
          illustration_quality_threshold?: number | null
          is_active?: boolean
          last_run_at?: string | null
          next_run_at?: string
          quality_threshold?: number | null
          scrape_frequency_hours?: number
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_automation_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_automation_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_backups: {
        Row: {
          created_at: string
          id: string
          owner_id: string | null
          reason: string
          snapshot: NonNullable<Json>
          topic_id: string
          topic_name: string
          topic_slug: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          owner_id?: string | null
          reason?: string
          snapshot: NonNullable<Json>
          topic_id: string
          topic_name: string
          topic_slug?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          owner_id?: string | null
          reason?: string
          snapshot?: NonNullable<Json>
          topic_id?: string
          topic_name?: string
          topic_slug?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      topic_category_settings: {
        Row: {
          automation_mode: string
          category_id: string
          created_at: string
          enabled: boolean
          geographic_radius_miles: number | null
          id: string
          relevance_threshold: number | null
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          automation_mode?: string
          category_id: string
          created_at?: string
          enabled?: boolean
          geographic_radius_miles?: number | null
          id?: string
          relevance_threshold?: number | null
          topic_id: string
          updated_at?: string
        }
        Update: {
          automation_mode?: string
          category_id?: string
          created_at?: string
          enabled?: boolean
          geographic_radius_miles?: number | null
          id?: string
          relevance_threshold?: number | null
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_category_settings_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "story_categories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_category_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_category_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_engagement_metrics: {
        Row: {
          created_at: string
          id: string
          metric_type: string
          topic_id: string
          user_agent: string | null
          visitor_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          metric_type: string
          topic_id: string
          user_agent?: string | null
          visitor_id: string
        }
        Update: {
          created_at?: string
          id?: string
          metric_type?: string
          topic_id?: string
          user_agent?: string | null
          visitor_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_engagement_metrics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_engagement_metrics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_event_categories: {
        Row: {
          category: string
          created_at: string
          state: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          state?: string
          topic_id: string
        }
        Update: {
          category?: string
          created_at?: string
          state?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_event_categories_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_event_categories_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_event_clusters: {
        Row: {
          accent_color: string | null
          art_category: string | null
          art_image_url: string | null
          created_at: string
          decided_at: string | null
          id: string
          name: string
          pinned: boolean
          status: string
          tags: string[]
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_color?: string | null
          art_category?: string | null
          art_image_url?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          name: string
          pinned?: boolean
          status?: string
          tags: string[]
          topic_id: string
          updated_at?: string
        }
        Update: {
          accent_color?: string | null
          art_category?: string | null
          art_image_url?: string | null
          created_at?: string
          decided_at?: string | null
          id?: string
          name?: string
          pinned?: boolean
          status?: string
          tags?: string[]
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_event_clusters_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_event_clusters_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_event_preferences: {
        Row: {
          created_at: string
          event_type: string
          id: string
          is_enabled: boolean
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          is_enabled?: boolean
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          is_enabled?: boolean
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_event_preferences_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_event_preferences_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_insight_settings: {
        Row: {
          created_at: string | null
          events_cards_enabled: boolean
          id: string
          is_premium_tier: boolean | null
          parliamentary_cards_enabled: boolean
          play_mode_enabled: boolean | null
          quiz_cards_enabled: boolean | null
          reader_event_submissions: boolean
          sift_enabled: boolean | null
          social_proof_enabled: boolean | null
          story_momentum_enabled: boolean | null
          this_time_last_month_enabled: boolean | null
          topic_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          events_cards_enabled?: boolean
          id?: string
          is_premium_tier?: boolean | null
          parliamentary_cards_enabled?: boolean
          play_mode_enabled?: boolean | null
          quiz_cards_enabled?: boolean | null
          reader_event_submissions?: boolean
          sift_enabled?: boolean | null
          social_proof_enabled?: boolean | null
          story_momentum_enabled?: boolean | null
          this_time_last_month_enabled?: boolean | null
          topic_id: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          events_cards_enabled?: boolean
          id?: string
          is_premium_tier?: boolean | null
          parliamentary_cards_enabled?: boolean
          play_mode_enabled?: boolean | null
          quiz_cards_enabled?: boolean | null
          reader_event_submissions?: boolean
          sift_enabled?: boolean | null
          social_proof_enabled?: boolean | null
          story_momentum_enabled?: boolean | null
          this_time_last_month_enabled?: boolean | null
          topic_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topic_insight_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_insight_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_mcp_keys: {
        Row: {
          created_at: string
          id: string
          key_hash: string
          key_prefix: string
          label: string | null
          last_used_at: string | null
          revoked_at: string | null
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          key_hash: string
          key_prefix: string
          label?: string | null
          last_used_at?: string | null
          revoked_at?: string | null
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          key_hash?: string
          key_prefix?: string
          label?: string | null
          last_used_at?: string | null
          revoked_at?: string | null
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_mcp_keys_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_mcp_keys_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_memberships: {
        Row: {
          created_at: string | null
          id: string
          role: string
          topic_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          role?: string
          topic_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          role?: string
          topic_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_memberships_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_memberships_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_newsletter_signups: {
        Row: {
          consent_given_at: string | null
          consent_ip_hash: string | null
          created_at: string
          email: string | null
          email_verified: boolean | null
          first_name: string | null
          frequency: string
          id: string
          is_active: boolean
          name: string | null
          notification_type: string | null
          push_subscription: Json | null
          signup_source: string
          source_domain: string | null
          topic_id: string | null
          unsubscribe_token: string | null
          updated_at: string
          verification_sent_at: string | null
          verification_token: string | null
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          consent_given_at?: string | null
          consent_ip_hash?: string | null
          created_at?: string
          email?: string | null
          email_verified?: boolean | null
          first_name?: string | null
          frequency?: string
          id?: string
          is_active?: boolean
          name?: string | null
          notification_type?: string | null
          push_subscription?: Json | null
          signup_source?: string
          source_domain?: string | null
          topic_id?: string | null
          unsubscribe_token?: string | null
          updated_at?: string
          verification_sent_at?: string | null
          verification_token?: string | null
          verified_at?: string | null
        }
        Update: {
          consent_given_at?: string | null
          consent_ip_hash?: string | null
          created_at?: string
          email?: string | null
          email_verified?: boolean | null
          first_name?: string | null
          frequency?: string
          id?: string
          is_active?: boolean
          name?: string | null
          notification_type?: string | null
          push_subscription?: Json | null
          signup_source?: string
          source_domain?: string | null
          topic_id?: string | null
          unsubscribe_token?: string | null
          updated_at?: string
          verification_sent_at?: string | null
          verification_token?: string | null
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topic_newsletter_signups_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_newsletter_signups_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_period_reviews: {
        Row: {
          created_at: string
          data: NonNullable<Json>
          generated_at: string
          id: string
          is_public: boolean
          label: string
          narrative: string | null
          period_end: string
          period_start: string
          slug: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data?: NonNullable<Json>
          generated_at?: string
          id?: string
          is_public?: boolean
          label: string
          narrative?: string | null
          period_end: string
          period_start: string
          slug: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          data?: NonNullable<Json>
          generated_at?: string
          id?: string
          is_public?: boolean
          label?: string
          narrative?: string | null
          period_end?: string
          period_start?: string
          slug?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_period_reviews_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_period_reviews_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_roundups: {
        Row: {
          audio_generated_at: string | null
          audio_script: string | null
          audio_url: string | null
          created_at: string
          id: string
          is_published: boolean
          period_end: string
          period_start: string
          roundup_type: string
          slide_data: NonNullable<Json>
          stats: NonNullable<Json>
          story_ids: string[]
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audio_generated_at?: string | null
          audio_script?: string | null
          audio_url?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          period_end: string
          period_start: string
          roundup_type: string
          slide_data?: NonNullable<Json>
          stats?: NonNullable<Json>
          story_ids?: string[]
          topic_id: string
          updated_at?: string
        }
        Update: {
          audio_generated_at?: string | null
          audio_script?: string | null
          audio_url?: string | null
          created_at?: string
          id?: string
          is_published?: boolean
          period_end?: string
          period_start?: string
          roundup_type?: string
          slide_data?: NonNullable<Json>
          stats?: NonNullable<Json>
          story_ids?: string[]
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_roundups_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_roundups_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_sentiment_settings: {
        Row: {
          analysis_frequency_hours: number | null
          comparison_cards_enabled: boolean | null
          created_at: string | null
          enabled: boolean | null
          excluded_keywords: string[] | null
          id: string
          keyword_cards_enabled: boolean | null
          last_analysis_at: string | null
          topic_id: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          analysis_frequency_hours?: number | null
          comparison_cards_enabled?: boolean | null
          created_at?: string | null
          enabled?: boolean | null
          excluded_keywords?: string[] | null
          id?: string
          keyword_cards_enabled?: boolean | null
          last_analysis_at?: string | null
          topic_id?: string | null
          updated_at?: string | null
        }
        Update: {
          analysis_frequency_hours?: number | null
          comparison_cards_enabled?: boolean | null
          created_at?: string | null
          enabled?: boolean | null
          excluded_keywords?: string[] | null
          id?: string
          keyword_cards_enabled?: boolean | null
          last_analysis_at?: string | null
          topic_id?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topic_sentiment_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_sentiment_settings_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: true
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_slug_history: {
        Row: {
          created_at: string
          old_slug: string
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          old_slug: string
          topic_id: string
        }
        Update: {
          created_at?: string
          old_slug?: string
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_slug_history_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_slug_history_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_sources: {
        Row: {
          created_at: string
          id: string
          is_active: boolean
          last_new_at: string | null
          next_check_after: string | null
          quiet_reads: number
          source_config: Json | null
          source_id: string
          topic_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_active?: boolean
          last_new_at?: string | null
          next_check_after?: string | null
          quiet_reads?: number
          source_config?: Json | null
          source_id: string
          topic_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          is_active?: boolean
          last_new_at?: string | null
          next_check_after?: string | null
          quiet_reads?: number
          source_config?: Json | null
          source_id?: string
          topic_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "topic_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_sources_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "content_sources_basic"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_sources_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topic_tracked_mps: {
        Row: {
          constituency: string
          created_at: string | null
          detection_confidence:
            | Database["public"]["Enums"]["mp_detection_confidence"]
            | null
          id: string
          is_auto_detected: boolean | null
          is_primary: boolean | null
          mp_id: number
          mp_name: string
          mp_party: string
          topic_id: string
          tracking_enabled: boolean | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          constituency: string
          created_at?: string | null
          detection_confidence?:
            | Database["public"]["Enums"]["mp_detection_confidence"]
            | null
          id?: string
          is_auto_detected?: boolean | null
          is_primary?: boolean | null
          mp_id: number
          mp_name: string
          mp_party: string
          topic_id: string
          tracking_enabled?: boolean | null
          updated_at?: string | null
        }
        Update: {
          constituency?: string
          created_at?: string | null
          detection_confidence?:
            | Database["public"]["Enums"]["mp_detection_confidence"]
            | null
          id?: string
          is_auto_detected?: boolean | null
          is_primary?: boolean | null
          mp_id?: number
          mp_name?: string
          mp_party?: string
          topic_id?: string
          tracking_enabled?: boolean | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "topic_tracked_mps_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "topic_tracked_mps_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      topics: {
        Row: {
          ai_summary_tag: boolean
          api_include_photos: boolean
          archived_at: string | null
          archived_by: string | null
          audience_expertise:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          audio_briefings_daily_enabled: boolean | null
          audio_briefings_weekly_enabled: boolean | null
          auto_simplify_enabled: boolean | null
          automated_insights_enabled: boolean | null
          automation_quality_threshold: number | null
          big_story_override: boolean
          brand_safe_pictures: boolean
          branding_config: Json | null
          community_config: Json | null
          community_intelligence_enabled: boolean | null
          community_pulse_frequency: number | null
          competing_regions: string[] | null
          coverage_setup_state: NonNullable<Json>
          created_at: string | null
          created_by: string
          custom_css: Json | null
          default_tone: Database["public"]["Enums"]["tone_type"] | null
          default_writing_style: string | null
          deletion_protected: boolean
          description: string | null
          donation_config: Json | null
          donation_enabled: boolean | null
          drip_end_hour: number | null
          drip_feed_enabled: boolean | null
          drip_release_interval_hours: number | null
          drip_start_hour: number | null
          drip_stories_per_release: number | null
          email_subscriptions_enabled: boolean | null
          event_cards: string | null
          event_currency: string | null
          event_photos_enabled: boolean
          event_source_url: string | null
          events_enabled: boolean | null
          events_last_checked_at: string | null
          events_last_new_count: number
          family_safe: boolean
          feed_lead: string
          house_style_examples: string | null
          house_style_notes: string | null
          id: string
          illustration_accent_color: string | null
          illustration_primary_color: string | null
          illustration_style: Database["public"]["Enums"]["illustration_style_enum"]
          is_active: boolean | null
          is_archived: boolean | null
          is_public: boolean | null
          keywords: string[] | null
          landmark_descriptions: NonNullable<Json>
          landmark_reference_images: NonNullable<Json>
          landmark_setup_state: NonNullable<Json>
          landmarks: string[] | null
          locality_strength: number
          max_article_age_days: number | null
          mcp_access: string
          mcp_enabled: boolean
          name: string
          nearby_places: NonNullable<Json>
          negative_keywords: string[] | null
          organizations: string[] | null
          parliamentary_last_collection_at: string | null
          parliamentary_last_weekly_roundup_at: string | null
          parliamentary_tracking_enabled: boolean | null
          picture_style_card: Json | null
          pinned_at: string | null
          pinned_daily_led_at: string | null
          pinned_story_id: string | null
          pinned_until: string | null
          postcodes: string[] | null
          public_widget_builder_enabled: boolean | null
          region: string | null
          rss_enabled: boolean | null
          slug: string | null
          social_sources_enabled: boolean
          story_adaptive_max_cards: number
          story_adaptive_min_cards: number
          story_cover_style: string
          story_length: string
          topic_type: string
          updated_at: string | null
          use_publisher_photos: boolean
          weekly_email_enabled: boolean
        }
        ComputedFields: never
        Insert: {
          ai_summary_tag?: boolean
          api_include_photos?: boolean
          archived_at?: string | null
          archived_by?: string | null
          audience_expertise?:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          audio_briefings_daily_enabled?: boolean | null
          audio_briefings_weekly_enabled?: boolean | null
          auto_simplify_enabled?: boolean | null
          automated_insights_enabled?: boolean | null
          automation_quality_threshold?: number | null
          big_story_override?: boolean
          brand_safe_pictures?: boolean
          branding_config?: Json | null
          community_config?: Json | null
          community_intelligence_enabled?: boolean | null
          community_pulse_frequency?: number | null
          competing_regions?: string[] | null
          coverage_setup_state?: NonNullable<Json>
          created_at?: string | null
          created_by: string
          custom_css?: Json | null
          default_tone?: Database["public"]["Enums"]["tone_type"] | null
          default_writing_style?: string | null
          deletion_protected?: boolean
          description?: string | null
          donation_config?: Json | null
          donation_enabled?: boolean | null
          drip_end_hour?: number | null
          drip_feed_enabled?: boolean | null
          drip_release_interval_hours?: number | null
          drip_start_hour?: number | null
          drip_stories_per_release?: number | null
          email_subscriptions_enabled?: boolean | null
          event_cards?: string | null
          event_currency?: string | null
          event_photos_enabled?: boolean
          event_source_url?: string | null
          events_enabled?: boolean | null
          events_last_checked_at?: string | null
          events_last_new_count?: number
          family_safe?: boolean
          feed_lead?: string
          house_style_examples?: string | null
          house_style_notes?: string | null
          id?: string
          illustration_accent_color?: string | null
          illustration_primary_color?: string | null
          illustration_style?: Database["public"]["Enums"]["illustration_style_enum"]
          is_active?: boolean | null
          is_archived?: boolean | null
          is_public?: boolean | null
          keywords?: string[] | null
          landmark_descriptions?: NonNullable<Json>
          landmark_reference_images?: NonNullable<Json>
          landmark_setup_state?: NonNullable<Json>
          landmarks?: string[] | null
          locality_strength?: number
          max_article_age_days?: number | null
          mcp_access?: string
          mcp_enabled?: boolean
          name: string
          nearby_places?: NonNullable<Json>
          negative_keywords?: string[] | null
          organizations?: string[] | null
          parliamentary_last_collection_at?: string | null
          parliamentary_last_weekly_roundup_at?: string | null
          parliamentary_tracking_enabled?: boolean | null
          picture_style_card?: Json | null
          pinned_at?: string | null
          pinned_daily_led_at?: string | null
          pinned_story_id?: string | null
          pinned_until?: string | null
          postcodes?: string[] | null
          public_widget_builder_enabled?: boolean | null
          region?: string | null
          rss_enabled?: boolean | null
          slug?: string | null
          social_sources_enabled?: boolean
          story_adaptive_max_cards?: number
          story_adaptive_min_cards?: number
          story_cover_style?: string
          story_length?: string
          topic_type?: string
          updated_at?: string | null
          use_publisher_photos?: boolean
          weekly_email_enabled?: boolean
        }
        Update: {
          ai_summary_tag?: boolean
          api_include_photos?: boolean
          archived_at?: string | null
          archived_by?: string | null
          audience_expertise?:
            | Database["public"]["Enums"]["audience_expertise"]
            | null
          audio_briefings_daily_enabled?: boolean | null
          audio_briefings_weekly_enabled?: boolean | null
          auto_simplify_enabled?: boolean | null
          automated_insights_enabled?: boolean | null
          automation_quality_threshold?: number | null
          big_story_override?: boolean
          brand_safe_pictures?: boolean
          branding_config?: Json | null
          community_config?: Json | null
          community_intelligence_enabled?: boolean | null
          community_pulse_frequency?: number | null
          competing_regions?: string[] | null
          coverage_setup_state?: NonNullable<Json>
          created_at?: string | null
          created_by?: string
          custom_css?: Json | null
          default_tone?: Database["public"]["Enums"]["tone_type"] | null
          default_writing_style?: string | null
          deletion_protected?: boolean
          description?: string | null
          donation_config?: Json | null
          donation_enabled?: boolean | null
          drip_end_hour?: number | null
          drip_feed_enabled?: boolean | null
          drip_release_interval_hours?: number | null
          drip_start_hour?: number | null
          drip_stories_per_release?: number | null
          email_subscriptions_enabled?: boolean | null
          event_cards?: string | null
          event_currency?: string | null
          event_photos_enabled?: boolean
          event_source_url?: string | null
          events_enabled?: boolean | null
          events_last_checked_at?: string | null
          events_last_new_count?: number
          family_safe?: boolean
          feed_lead?: string
          house_style_examples?: string | null
          house_style_notes?: string | null
          id?: string
          illustration_accent_color?: string | null
          illustration_primary_color?: string | null
          illustration_style?: Database["public"]["Enums"]["illustration_style_enum"]
          is_active?: boolean | null
          is_archived?: boolean | null
          is_public?: boolean | null
          keywords?: string[] | null
          landmark_descriptions?: NonNullable<Json>
          landmark_reference_images?: NonNullable<Json>
          landmark_setup_state?: NonNullable<Json>
          landmarks?: string[] | null
          locality_strength?: number
          max_article_age_days?: number | null
          mcp_access?: string
          mcp_enabled?: boolean
          name?: string
          nearby_places?: NonNullable<Json>
          negative_keywords?: string[] | null
          organizations?: string[] | null
          parliamentary_last_collection_at?: string | null
          parliamentary_last_weekly_roundup_at?: string | null
          parliamentary_tracking_enabled?: boolean | null
          picture_style_card?: Json | null
          pinned_at?: string | null
          pinned_daily_led_at?: string | null
          pinned_story_id?: string | null
          pinned_until?: string | null
          postcodes?: string[] | null
          public_widget_builder_enabled?: boolean | null
          region?: string | null
          rss_enabled?: boolean | null
          slug?: string | null
          social_sources_enabled?: boolean
          story_adaptive_max_cards?: number
          story_adaptive_min_cards?: number
          story_cover_style?: string
          story_length?: string
          topic_type?: string
          updated_at?: string | null
          use_publisher_photos?: boolean
          weekly_email_enabled?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "topics_pinned_story_id_fkey"
            columns: ["pinned_story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_alerts: {
        Row: {
          created_at: string
          emailed_at: string | null
          id: string
          metric: string
          period: string
          seen_at: string | null
          threshold: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          emailed_at?: string | null
          id?: string
          metric: string
          period: string
          seen_at?: string | null
          threshold: number
          user_id: string
        }
        Update: {
          created_at?: string
          emailed_at?: string | null
          id?: string
          metric?: string
          period?: string
          seen_at?: string | null
          threshold?: number
          user_id?: string
        }
        Relationships: []
      }
      usage_events: {
        Row: {
          actor: string
          created_at: string
          credits: number
          id: string
          kind: string
          outcome: string
          payer_id: string | null
          ref_id: string | null
          shadow: boolean
          stories: number
          topic_id: string | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          credits?: number
          id?: string
          kind: string
          outcome?: string
          payer_id?: string | null
          ref_id?: string | null
          shadow?: boolean
          stories?: number
          topic_id?: string | null
        }
        Update: {
          actor?: string
          created_at?: string
          credits?: number
          id?: string
          kind?: string
          outcome?: string
          payer_id?: string | null
          ref_id?: string | null
          shadow?: boolean
          stories?: number
          topic_id?: string | null
        }
        Relationships: []
      }
      user_credits: {
        Row: {
          billing_enforce_test: boolean
          billing_exempt: boolean
          created_at: string
          credits_balance: number
          daily_credit_cap: number | null
          id: string
          total_credits_purchased: number
          total_credits_used: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billing_enforce_test?: boolean
          billing_exempt?: boolean
          created_at?: string
          credits_balance?: number
          daily_credit_cap?: number | null
          id?: string
          total_credits_purchased?: number
          total_credits_used?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          billing_enforce_test?: boolean
          billing_exempt?: boolean
          created_at?: string
          credits_balance?: number
          daily_credit_cap?: number | null
          id?: string
          total_credits_purchased?: number
          total_credits_used?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      user_regions: {
        Row: {
          created_at: string
          id: string
          region: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          region: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          region?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      visuals: {
        Row: {
          alt_text: string | null
          created_at: string
          generation_prompt: string | null
          id: string
          image_data: string | null
          image_url: string | null
          slide_id: string
          style_preset: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alt_text?: string | null
          created_at?: string
          generation_prompt?: string | null
          id?: string
          image_data?: string | null
          image_url?: string | null
          slide_id: string
          style_preset?: string | null
          updated_at?: string
        }
        Update: {
          alt_text?: string | null
          created_at?: string
          generation_prompt?: string | null
          id?: string
          image_data?: string | null
          image_url?: string | null
          slide_id?: string
          style_preset?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "visuals_slide_id_fkey"
            columns: ["slide_id"]
            isOneToOne: false
            referencedRelation: "slides"
            referencedColumns: ["id"]
          },
        ]
      }
      voucher_codes: {
        Row: {
          amount_off_cents: number | null
          code: string
          created_at: string
          created_by: string | null
          duration_months: number | null
          expires_at: string | null
          free_months: number | null
          id: string
          is_active: boolean
          kind: string
          max_redemptions: number | null
          notes: string | null
          percent_off: number | null
          plan: string | null
          redeemed_count: number
          stripe_coupon_id: string | null
          stripe_promotion_code_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount_off_cents?: number | null
          code: string
          created_at?: string
          created_by?: string | null
          duration_months?: number | null
          expires_at?: string | null
          free_months?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          max_redemptions?: number | null
          notes?: string | null
          percent_off?: number | null
          plan?: string | null
          redeemed_count?: number
          stripe_coupon_id?: string | null
          stripe_promotion_code_id?: string | null
          updated_at?: string
        }
        Update: {
          amount_off_cents?: number | null
          code?: string
          created_at?: string
          created_by?: string | null
          duration_months?: number | null
          expires_at?: string | null
          free_months?: number | null
          id?: string
          is_active?: boolean
          kind?: string
          max_redemptions?: number | null
          notes?: string | null
          percent_off?: number | null
          plan?: string | null
          redeemed_count?: number
          stripe_coupon_id?: string | null
          stripe_promotion_code_id?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      voucher_redemptions: {
        Row: {
          email: string | null
          id: string
          redeemed_at: string
          stripe_session_id: string | null
          user_id: string
          voucher_code_id: string
        }
        ComputedFields: never
        Insert: {
          email?: string | null
          id?: string
          redeemed_at?: string
          stripe_session_id?: string | null
          user_id: string
          voucher_code_id: string
        }
        Update: {
          email?: string | null
          id?: string
          redeemed_at?: string
          stripe_session_id?: string | null
          user_id?: string
          voucher_code_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "voucher_redemptions_voucher_code_id_fkey"
            columns: ["voucher_code_id"]
            isOneToOne: false
            referencedRelation: "voucher_codes"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist: {
        Row: {
          bounce_reason: string | null
          bounce_type: string | null
          bounced_at: string | null
          complained_at: string | null
          confirmation_error: string | null
          confirmation_sent_at: string | null
          created_at: string
          email: string
          follow_up_error: string | null
          follow_up_opted_out: boolean
          follow_up_sent_at: string | null
          id: string
          invite_token: string
          last_digest_at: string | null
          last_email_event: string | null
          last_email_event_at: string | null
          plan: string | null
        }
        ComputedFields: never
        Insert: {
          bounce_reason?: string | null
          bounce_type?: string | null
          bounced_at?: string | null
          complained_at?: string | null
          confirmation_error?: string | null
          confirmation_sent_at?: string | null
          created_at?: string
          email: string
          follow_up_error?: string | null
          follow_up_opted_out?: boolean
          follow_up_sent_at?: string | null
          id?: string
          invite_token?: string
          last_digest_at?: string | null
          last_email_event?: string | null
          last_email_event_at?: string | null
          plan?: string | null
        }
        Update: {
          bounce_reason?: string | null
          bounce_type?: string | null
          bounced_at?: string | null
          complained_at?: string | null
          confirmation_error?: string | null
          confirmation_sent_at?: string | null
          created_at?: string
          email?: string
          follow_up_error?: string | null
          follow_up_opted_out?: boolean
          follow_up_sent_at?: string | null
          id?: string
          invite_token?: string
          last_digest_at?: string | null
          last_email_event?: string | null
          last_email_event_at?: string | null
          plan?: string | null
        }
        Relationships: []
      }
      waitlist_responses: {
        Row: {
          answers: NonNullable<Json>
          completed_at: string | null
          created_at: string
          id: string
          is_preview: boolean
          updated_at: string
          waitlist_id: string | null
          wants_early_access: boolean
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          id?: string
          is_preview?: boolean
          updated_at?: string
          waitlist_id?: string | null
          wants_early_access?: boolean
        }
        Update: {
          answers?: NonNullable<Json>
          completed_at?: string | null
          created_at?: string
          id?: string
          is_preview?: boolean
          updated_at?: string
          waitlist_id?: string | null
          wants_early_access?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "waitlist_responses_waitlist_id_fkey"
            columns: ["waitlist_id"]
            isOneToOne: false
            referencedRelation: "waitlist"
            referencedColumns: ["id"]
          },
        ]
      }
      weekly_digest_history: {
        Row: {
          created_at: string | null
          delivery_method: string | null
          failure_count: number | null
          id: string
          metadata: Json | null
          recipient_count: number
          sent_at: string
          stories_included: NonNullable<Json>
          success_count: number | null
          topic_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          delivery_method?: string | null
          failure_count?: number | null
          id?: string
          metadata?: Json | null
          recipient_count: number
          sent_at?: string
          stories_included: NonNullable<Json>
          success_count?: number | null
          topic_id: string
        }
        Update: {
          created_at?: string | null
          delivery_method?: string | null
          failure_count?: number | null
          id?: string
          metadata?: Json | null
          recipient_count?: number
          sent_at?: string
          stories_included?: NonNullable<Json>
          success_count?: number | null
          topic_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "weekly_digest_history_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "weekly_digest_history_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
      widget_analytics: {
        Row: {
          created_at: string
          event_type: string
          id: string
          referrer_url: string | null
          story_id: string | null
          topic_id: string
          visitor_hash: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_type: string
          id?: string
          referrer_url?: string | null
          story_id?: string | null
          topic_id: string
          visitor_hash?: string | null
        }
        Update: {
          created_at?: string
          event_type?: string
          id?: string
          referrer_url?: string | null
          story_id?: string | null
          topic_id?: string
          visitor_hash?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "widget_analytics_story_id_fkey"
            columns: ["story_id"]
            isOneToOne: false
            referencedRelation: "stories"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "widget_analytics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "safe_public_topics"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "widget_analytics_topic_id_fkey"
            columns: ["topic_id"]
            isOneToOne: false
            referencedRelation: "topics"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      content_sources_basic: {
        Row: {
          articles_scraped: number | null
          canonical_domain: string | null
          content_type: string | null
          created_at: string | null
          credibility_score: number | null
          id: string | null
          is_active: boolean | null
          is_blacklisted: boolean | null
          is_whitelisted: boolean | null
          last_scraped_at: string | null
          region: string | null
          source_name: string | null
          source_type: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          articles_scraped?: number | null
          canonical_domain?: string | null
          content_type?: string | null
          created_at?: string | null
          credibility_score?: number | null
          id?: string | null
          is_active?: boolean | null
          is_blacklisted?: boolean | null
          is_whitelisted?: boolean | null
          last_scraped_at?: string | null
          region?: string | null
          source_name?: string | null
          source_type?: string | null
          updated_at?: string | null
        }
        Update: {
          articles_scraped?: number | null
          canonical_domain?: string | null
          content_type?: string | null
          created_at?: string | null
          credibility_score?: number | null
          id?: string | null
          is_active?: boolean | null
          is_blacklisted?: boolean | null
          is_whitelisted?: boolean | null
          last_scraped_at?: string | null
          region?: string | null
          source_name?: string | null
          source_type?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      safe_public_topics: {
        Row: {
          created_at: string | null
          description: string | null
          id: string | null
          is_active: boolean | null
          is_public: boolean | null
          name: string | null
          region: string | null
          slug: string | null
          topic_type: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          description?: string | null
          id?: string | null
          is_active?: boolean | null
          is_public?: boolean | null
          name?: string | null
          region?: string | null
          slug?: string | null
          topic_type?: string | null
        }
        Update: {
          created_at?: string | null
          description?: string | null
          id?: string | null
          is_active?: boolean | null
          is_public?: boolean | null
          name?: string | null
          region?: string | null
          slug?: string | null
          topic_type?: string | null
        }
        Relationships: []
      }
      user_credits_summary: {
        Row: {
          credits_balance: number | null
          total_credits_purchased: number | null
          total_credits_used: number | null
          transactions_last_30_days: number | null
          updated_at: string | null
          usage_last_30_days: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      _agency_alert: {
        Args: {
          p_agency: string
          p_level: string
          p_message: string
          p_period: string
          p_topic: string
        }
        Returns: undefined
      }
      _agency_log: {
        Args: {
          p_agency: string
          p_credits: number
          p_extra?: Json
          p_kind: string
          p_ref: string
          p_topic: string
        }
        Returns: undefined
      }
      _impl_ab_test_stats: {
        Args: { p_days?: number; p_test_name: string }
        Returns: {
          clicks: number
          ctr: number
          impressions: number
          unique_visitors: number
          variant: string
        }[]
      }
      _impl_add_source_to_topic: {
        Args: {
          p_source_config?: Json
          p_source_id: string
          p_topic_id: string
        }
        Returns: boolean
      }
      _impl_approve_article_for_generation: {
        Args: { article_uuid: string }
        Returns: boolean
      }
      _impl_delete_story_cascade: {
        Args: { p_story_id: string }
        Returns: Json
      }
      _impl_get_admin_topic_stories: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_status?: string
          p_topic_id: string
        }
        Returns: {
          animated_illustration_url: string
          animation_suggestions: string[]
          article_author: string
          article_id: string
          article_published_at: string
          article_title: string
          article_url: string
          audience_expertise: string
          cover_illustration_prompt: string
          cover_illustration_url: string
          created_at: string
          id: string
          illustration_generated_at: string
          is_published: boolean
          scheduled_publish_at: string
          shared_content_id: string
          slide_count: number
          slide_type: string
          status: string
          story_type: string
          title: string
          tone: string
          topic_article_id: string
          updated_at: string
          writing_style: string
        }[]
      }
      _impl_get_stories_unified:
        | {
            Args: { p_topic_id?: string }
            Returns: {
              article_id: string
              audience_expertise: string
              author: string
              cover_illustration_prompt: string
              cover_illustration_url: string
              created_at: string
              id: string
              illustration_generated_at: string
              is_published: boolean
              shared_content_id: string
              slides: Json
              slides_count: number
              slidetype: string
              source_type: string
              source_url: string
              status: string
              title: string
              tone: string
              topic_article_id: string
              updated_at: string
              word_count: number
              writing_style: string
            }[]
          }
        | {
            Args: {
              p_limit?: number
              p_offset?: number
              p_status?: string
              p_topic_id: string
            }
            Returns: {
              article_id: string
              author: string
              cover_illustration_prompt: string
              cover_illustration_url: string
              created_at: string
              id: string
              is_published: boolean
              publication_name: string
              quality_score: number
              shared_content_id: string
              slides: Json
              source_url: string
              status: string
              title: string
              topic_article_id: string
              updated_at: string
              word_count: number
            }[]
          }
      _impl_get_topic_articles_multi_tenant: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_status?: string
          p_topic_id: string
        }
        Returns: {
          author: string
          body: string
          canonical_url: string
          content_checksum: string
          content_quality_score: number
          created_at: string
          id: string
          image_url: string
          import_metadata: Json
          keyword_matches: string[]
          language: string
          last_seen_at: string
          normalized_url: string
          originality_confidence: number
          processing_status: string
          published_at: string
          regional_relevance_score: number
          shared_content_id: string
          source_domain: string
          source_id: string
          title: string
          topic_id: string
          updated_at: string
          url: string
          word_count: number
        }[]
      }
      _impl_migrate_articles_to_multi_tenant: {
        Args: { p_limit?: number }
        Returns: Json
      }
      _impl_remove_source_from_topic: {
        Args: { p_source_id: string; p_topic_id: string }
        Returns: boolean
      }
      _impl_rescore_articles_for_topic: {
        Args: { p_topic_id: string }
        Returns: undefined
      }
      _impl_source_health_stats: {
        Args: { p_topic_id: string }
        Returns: {
          articles_last_7_days: number
          consecutive_failures: number
          last_success_at: string
          source_id: string
          source_name: string
          success_rate: number
        }[]
      }
      _impl_source_value: {
        Args: { p_topic_id?: string }
        Returns: {
          credits: number
          deepseek_calls: number
          kept: number
          kind: string
          source_id: string
          topic_id: string
        }[]
      }
      _impl_topic_engagement_averages: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          avg_carousel_swipes: number
          avg_final_slides_seen: number
          avg_stories_engaged: number
          play_mode_visitors_week: number
          total_completed: number
          total_source_clicks: number
          total_stories_engaged: number
          total_visitors: number
        }[]
      }
      _impl_topic_install_stats: {
        Args: { p_topic_id: string }
        Returns: {
          installs_this_week: number
          installs_total: number
        }[]
      }
      _impl_topic_interaction_stats: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          articles_swiped: number
          share_clicks: number
          total_swipes: number
        }[]
      }
      _impl_topic_registrant_stats: {
        Args: { p_topic_id: string }
        Returns: {
          registrants_this_week: number
          registrants_total: number
        }[]
      }
      _impl_topic_source_stats: {
        Args: { p_topic_id: string }
        Returns: {
          canonical_domain: string
          feed_url: string
          is_active: boolean
          is_gathering: boolean
          last_story_date: string
          source_id: string
          source_name: string
          stories_published_7d: number
          stories_published_total: number
        }[]
      }
      _impl_user_dashboard_stats: {
        Args: { p_user_id: string }
        Returns: {
          articles_disliked: number
          articles_in_arrivals: number
          articles_liked: number
          avg_carousel_swipes: number
          avg_final_slides_seen: number
          avg_stories_engaged: number
          installs_this_week: number
          installs_total: number
          play_mode_visits_week: number
          quiz_responses_count: number
          registrants_this_week: number
          registrants_total: number
          share_clicks: number
          source_clicks: number
          stories_published_week: number
          topic_id: string
          visits_last_week: number
          visits_this_week: number
          visits_today: number
        }[]
      }
      _owner_published_stories: {
        Args: { p_since: string; p_user: string }
        Returns: number
      }
      add_source_to_topic: {
        Args: {
          p_source_config?: Json
          p_source_id: string
          p_topic_id: string
        }
        Returns: boolean
      }
      add_user_credits: {
        Args: {
          p_credits_amount: number
          p_description?: string
          p_transaction_type?: string
          p_user_id: string
        }
        Returns: Json
      }
      admin_agencies_overview: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_archive_rows: { Args: { p_table: string }; Returns: Json }
      admin_customer_directory: { Args: { p_query: string }; Returns: Json }
      admin_feed_health: {
        Args: Record<PropertyKey, never>
        Returns: {
          changed_at: string
          checked_at: string
          name: string
          reason: string
          slug: string
          status: string
          topic_id: string
        }[]
      }
      admin_feed_sources: { Args: Record<PropertyKey, never>; Returns: Json }
      admin_picture_references: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      admin_reader_consistency: {
        Args: Record<PropertyKey, never>
        Returns: {
          card_readers: number
          name: string
          page_loads: number
          tab_readers: number
          topic_id: string
        }[]
      }
      admin_save_overhead: {
        Args: {
          p_cost: number
          p_currency: string
          p_id: string
          p_notes: string
          p_service: string
          p_share: number
        }
        Returns: string
      }
      admin_set_billing_exempt: {
        Args: { p_exempt: boolean; p_user: string }
        Returns: Json
      }
      admin_set_social_trial: {
        Args: { p_enabled: boolean; p_topic_id: string }
        Returns: boolean
      }
      admin_social_trials: { Args: Record<PropertyKey, never>; Returns: Json }
      agencies_enabled: { Args: Record<PropertyKey, never>; Returns: boolean }
      agency_allocate: {
        Args: {
          p_agency: string
          p_credits: number
          p_from_topic: string
          p_to_topic: string
        }
        Returns: Json
      }
      agency_attach_feed: {
        Args: { p_agency: string; p_client_name?: string; p_topic: string }
        Returns: Json
      }
      agency_cancel_invite: { Args: { p_invite: string }; Returns: Json }
      agency_claim_invites: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      agency_create: {
        Args: {
          p_admin_email: string
          p_currency: string
          p_is_test?: boolean
          p_name: string
        }
        Returns: string
      }
      agency_credit_topup: {
        Args: {
          p_agency: string
          p_amount_paid?: number
          p_credits: number
          p_currency?: string
          p_invoice_ref?: string
          p_note?: string
          p_ref: string
          p_source: string
          p_stripe_ref?: string
        }
        Returns: Json
      }
      agency_detach_feed: { Args: { p_topic: string }; Returns: Json }
      agency_feed_pause_reason: { Args: { p_topic: string }; Returns: string }
      agency_feed_status: { Args: { p_topic: string }; Returns: Json }
      agency_grant_allowance: {
        Args: { p_agency: string; p_credits?: number; p_period: string }
        Returns: number
      }
      agency_invite: {
        Args: { p_agency: string; p_email: string; p_role?: string }
        Returns: Json
      }
      agency_ledger_page: {
        Args: { p_agency: string; p_limit?: number }
        Returns: {
          actor_id: string | null
          agency_id: string
          allowance_after: number | null
          amount_paid: number | null
          created_at: string
          credits: number
          currency: string | null
          feed_after: number | null
          id: string
          invoice_ref: string | null
          kind: string
          note: string | null
          pot_after: number | null
          ref_id: string | null
          source: string | null
          spend_kind: string | null
          stripe_ref: string | null
          topic_id: string | null
        }[]
        SetofOptions: {
          from: "*"
          to: "agency_ledger"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      agency_overview: { Args: { p_agency: string }; Returns: Json }
      agency_remove_member: {
        Args: { p_agency: string; p_user: string }
        Returns: Json
      }
      agency_reverse_topup: {
        Args: {
          p_agency: string
          p_credits: number
          p_note?: string
          p_ref: string
        }
        Returns: Json
      }
      agency_set_billing: {
        Args: {
          p_agency: string
          p_customer: string
          p_end: string
          p_quantity: number
          p_start: string
          p_status: string
          p_subscription: string
        }
        Returns: undefined
      }
      agency_set_hold: {
        Args: { p_agency: string; p_hold: boolean; p_message?: string }
        Returns: Json
      }
      agency_spend: {
        Args: {
          p_credits: number
          p_kind?: string
          p_ref: string
          p_topic: string
        }
        Returns: Json
      }
      agency_spend_report: {
        Args: { p_agency: string; p_month: string }
        Returns: {
          client_name: string
          credits: number
          feed_name: string
          spend_kind: string
          topic_id: string
        }[]
      }
      ai_fallbacks_daily: {
        Args: { p_days?: number }
        Returns: {
          calls: number
          day: string
          job: string
          reason: string
        }[]
      }
      ai_ladder_daily: {
        Args: { p_days?: number }
        Returns: {
          calls: number
          credits: number
          day: string
          errors: number
          failed: number
          flagged: number
          job: string
          mismatches: number
          model: string
          passed: number
          rung: number
          samples: number
        }[]
      }
      ai_ladder_items_daily: {
        Args: { p_days?: number }
        Returns: {
          climbed: number
          day: string
          flagged: number
          items: number
          job: string
        }[]
      }
      ai_ladder_samples_week: { Args: { p_job: string }; Returns: number }
      ai_ladder_stats: {
        Args: { p_days?: number; p_job: string }
        Returns: {
          failed: number
          kind: string
          model: string
          passed: number
        }[]
      }
      ai_spend_daily: {
        Args: { p_days?: number }
        Returns: {
          calls: number
          credits: number
          day: string
          failed: number
          job: string
          model: string
          provider: string
          refused: number
          usd: number
        }[]
      }
      ai_test_spend_daily: {
        Args: { p_days?: number }
        Returns: {
          calls: number
          credits: number
          day: string
          usd: number
        }[]
      }
      approve_article_for_generation: {
        Args: { article_uuid: string }
        Returns: boolean
      }
      approve_topic_article: {
        Args: {
          p_result_data?: Json
          p_slide_type: string
          p_tone: string
          p_topic_article_id: string
          p_writing_style: string
        }
        Returns: Json
      }
      archive_old_article_bodies: {
        Args: { cutoff_months?: number }
        Returns: number
      }
      archive_title_duplicates: {
        Args: Record<PropertyKey, never>
        Returns: {
          archived_count: number
          topic_slug: string
        }[]
      }
      article_is_public: { Args: { p_article_id: string }; Returns: boolean }
      auto_generate_missing_schedules: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      automation_pause_reason: {
        Args: { p_kind: string; p_user: string }
        Returns: string
      }
      billing_enforced: { Args: Record<PropertyKey, never>; Returns: boolean }
      billing_enforced_for: { Args: { p_user: string }; Returns: boolean }
      billing_owner_status: { Args: { p_user: string }; Returns: Json }
      build_topic_snapshot: { Args: { p_topic_id: string }; Returns: Json }
      bulk_cleanup_topic_content: {
        Args: { p_topic_id: string }
        Returns: Json
      }
      bulk_cleanup_user_topics: {
        Args: { p_action?: string; p_user_id: string }
        Returns: Json
      }
      bulk_delete_discarded_articles: {
        Args: { p_topic_id?: string }
        Returns: Json
      }
      bulk_delete_pending_articles: {
        Args: { p_topic_id?: string }
        Returns: Json
      }
      can_access_newsletter_signups: {
        Args: { p_topic_id: string }
        Returns: boolean
      }
      can_manage_topic: { Args: { p_topic_id: string }; Returns: boolean }
      can_publish_publicly: { Args: { p_owner: string }; Returns: boolean }
      can_view_source_repairs: {
        Args: { p_topic_id: string }
        Returns: boolean
      }
      can_view_topic_stats: { Args: { p_topic_id: string }; Returns: boolean }
      can_view_user_stats: { Args: { p_user_id: string }; Returns: boolean }
      check_feed_handle: {
        Args: { p_slug: string; p_topic_id: string }
        Returns: string
      }
      check_newsletter_signup_rate_limit: {
        Args: { p_email_hash: string; p_ip_hash?: string }
        Returns: boolean
      }
      check_source_validate_rate: { Args: { p_user: string }; Returns: boolean }
      check_topic_slug_available: { Args: { p_slug: string }; Returns: boolean }
      claim_feed_handover: { Args: { p_token: string }; Returns: string }
      claim_feed_idea: {
        Args: { p_per_visitor: number; p_total: number; p_visitor: string }
        Returns: string
      }
      claim_manual_gathers: {
        Args: { p_limit?: number; p_min_wait?: string; p_topic_id?: string }
        Returns: string[]
      }
      claim_source_heal: {
        Args: { p_source_id: string; p_topic_id: string; p_url: string }
        Returns: string
      }
      claim_story_illustration: {
        Args: { p_regenerate: boolean; p_story_id: string }
        Returns: string
      }
      cleanup_diane_abbott_stories_eastbourne: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cleanup_duplicate_articles: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cleanup_existing_duplicates: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cleanup_expired_community_insights: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_rate_limits: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_scraped_urls: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_old_system_logs: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      cleanup_orphaned_legacy_sources: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cleanup_orphaned_sources: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      cleanup_parliamentary_stories_for_topic: {
        Args: { p_topic_id: string }
        Returns: Json
      }
      cleanup_stuck_scrape_jobs: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      compute_feed_health: { Args: Record<PropertyKey, never>; Returns: number }
      count_topic_readers: {
        Args: { p_from: string; p_to?: string; p_topic_id: string }
        Returns: number
      }
      count_topic_visitors: {
        Args: { p_from: string; p_to?: string; p_topic_id: string }
        Returns: number
      }
      create_feed_api_token: { Args: { p_topic_id: string }; Returns: string }
      create_feed_handover: { Args: { p_topic_id: string }; Returns: string }
      create_story_from_multi_tenant: {
        Args: {
          p_shared_content_id: string
          p_status?: string
          p_title: string
          p_topic_article_id: string
        }
        Returns: string
      }
      create_topic_backup: {
        Args: { p_reason?: string; p_topic_id: string }
        Returns: string
      }
      decide_event_duplicate: {
        Args: {
          p_decision: string
          p_event_id: string
          p_other_event_id: string
          p_topic_id: string
        }
        Returns: boolean
      }
      deduct_user_credits: {
        Args: {
          p_credits_amount: number
          p_description?: string
          p_story_id?: string
          p_user_id: string
        }
        Returns: Json
      }
      delete_event_with_backfill: {
        Args: { event_id_param: string }
        Returns: {
          message: string
          success: boolean
        }[]
      }
      delete_story_cascade: { Args: { p_story_id: string }; Returns: Json }
      delete_topic_cascade: { Args: { p_topic_id: string }; Returns: Json }
      detect_article_duplicates:
        | {
            Args: { p_article_id: string }
            Returns: {
              detection_method: string
              duplicate_id: string
              similarity_score: number
            }[]
          }
        | {
            Args: { p_article_id: string; p_topic_id?: string }
            Returns: {
              detection_method: string
              duplicate_id: string
              similarity_score: number
            }[]
          }
      dismiss_topic_milestone: {
        Args: { p_key: string; p_topic_id: string }
        Returns: undefined
      }
      emergency_manual_scrape: { Args: { p_topic_id?: string }; Returns: Json }
      enqueue_manual_gather: {
        Args: { p_source_id: string; p_source_kind: string; p_topic_id: string }
        Returns: Json
      }
      event_merged_away: { Args: { p_event_id: string }; Returns: boolean }
      event_more_sources: { Args: { p_event_id: string }; Returns: Json }
      event_source_needs_review: {
        Args: { p_error: string; p_failures: number; p_id: string }
        Returns: boolean
      }
      event_text_key: { Args: { t: string }; Returns: string }
      events_same_place: { Args: { a: string; b: string }; Returns: boolean }
      feed_api_events: {
        Args: {
          p_category?: string
          p_feed: string
          p_from?: string
          p_limit?: number
          p_offset?: number
          p_to?: string
          p_token_hash: string
        }
        Returns: Json
      }
      feed_api_use_token: {
        Args: { p_hash: string; p_per_minute?: number }
        Returns: Json
      }
      find_duplicate_articles: {
        Args: { p_article_id: string; p_similarity_threshold?: number }
        Returns: {
          detection_method: string
          duplicate_id: string
          similarity_score: number
        }[]
      }
      finish_manual_gather: {
        Args: { p_ok: boolean; p_stories: number; p_topic_id: string }
        Returns: undefined
      }
      fix_sussex_express_sources: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      generate_story_slug: {
        Args: { story_id: string; title_text: string }
        Returns: string
      }
      get_ab_test_stats: {
        Args: { p_days?: number; p_test_name: string }
        Returns: {
          clicks: number
          ctr: number
          impressions: number
          unique_visitors: number
          variant: string
        }[]
      }
      get_admin_billing_overview: { Args: { p_days?: number }; Returns: Json }
      get_admin_slides_for_stories: {
        Args: { p_story_ids: string[] }
        Returns: {
          alt_text: string | null
          content: string
          created_at: string
          id: string
          links: Json | null
          slide_number: number
          story_id: string
          updated_at: string
          visual_prompt: string | null
          word_count: number
        }[]
        SetofOptions: {
          from: "*"
          to: "slides"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      get_admin_topic_stories: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_status?: string
          p_topic_id: string
        }
        Returns: {
          animated_illustration_url: string
          animation_suggestions: string[]
          article_author: string
          article_id: string
          article_published_at: string
          article_title: string
          article_url: string
          audience_expertise: string
          cover_illustration_prompt: string
          cover_illustration_url: string
          created_at: string
          id: string
          illustration_generated_at: string
          is_published: boolean
          scheduled_publish_at: string
          shared_content_id: string
          slide_count: number
          slide_type: string
          status: string
          story_type: string
          title: string
          tone: string
          topic_article_id: string
          updated_at: string
          writing_style: string
        }[]
      }
      get_article_content_unified: {
        Args: {
          p_article_id?: string
          p_shared_content_id?: string
          p_topic_article_id?: string
        }
        Returns: {
          author: string
          body: string
          canonical_url: string
          content_quality_score: number
          id: string
          image_url: string
          processing_status: string
          published_at: string
          regional_relevance_score: number
          source_type: string
          source_url: string
          title: string
          word_count: number
        }[]
      }
      get_content_sources_count: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      get_current_user_role: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["app_role"]
      }
      get_daily_story_counts: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          date: string
          story_count: number
        }[]
      }
      get_dashboard_feed_cards: {
        Args: { p_user_id: string }
        Returns: {
          arrivals_count: number
          best_day_date: string
          best_day_reads: number
          best_prior_day: number
          email_subscribers: number
          first_read_date: string
          installs_total: number
          loyal_reader_days: number
          median_stop_rate: number
          median_story_reads: number
          new_country: string
          new_country_readers: number
          new_referrer: string
          new_referrer_readers: number
          published_month: number
          published_total: number
          published_week: number
          push_subscribers: number
          readers_daily: number[]
          readers_month: number
          readers_prev_week: number
          readers_today: number
          readers_week: number
          readers_weekly: number[]
          reading_now: number
          reads_daily: number[]
          reads_daily_month: number[]
          reads_month: number
          reads_prev_week: number
          reads_total: number
          reads_week: number
          registrants_total: number
          return_rate_prev: number
          return_rate_week: number
          returning_week: number
          search_best_prior_week: number
          search_clicks_week: number
          search_impressions_prev: number
          search_impressions_total: number
          search_impressions_week: number
          search_weeks: number
          sources_count: number
          stop_qualifying_stories: number
          subscribers_total: number
          subscribers_week: number
          top_query: string
          top_search_story_clicks: number
          top_search_story_id: string
          top_search_story_title: string
          top_sources: Json
          top_stop_rate: number
          top_stop_seen: number
          top_stop_story_id: string
          top_stop_story_title: string
          top_story_id: string
          top_story_image: string
          top_story_reads: number
          top_story_title: string
          top_weekday: number
          top_weekday_share: number
          topic_id: string
          visits_daily: number[]
          visits_month: number
          visits_week: number
          weekly_reads: number[]
        }[]
      }
      get_discover_feeds: {
        Args: Record<PropertyKey, never>
        Returns: {
          description: string
          id: string
          name: string
          published_count: number
          region: string
          slug: string
          topic_type: string
        }[]
      }
      get_event_duplicate_checks: {
        Args: { p_topic_id: string }
        Returns: {
          event_id: string
          location: string
          other_event_id: string
          other_location: string
          other_source_name: string
          other_start_time: string
          other_title: string
          source_name: string
          start_date: string
          start_time: string
          title: string
        }[]
      }
      get_event_editorial: { Args: { p_event_id: string }; Returns: Json }
      get_feed_api_status: { Args: { p_topic_id: string }; Returns: Json }
      get_feed_billing_state: { Args: { p_topic_id: string }; Returns: Json }
      get_feed_editorial_profile: {
        Args: { p_topic_id: string }
        Returns: Json
      }
      get_feed_health: {
        Args: { p_topic_id: string }
        Returns: {
          checked_at: string
          owner_action: string
          review_source_id: string
          review_source_kind: string
          status: string
        }[]
      }
      get_feed_sentiment_cards_enabled: {
        Args: { _topic_id: string }
        Returns: boolean
      }
      get_gather_status: { Args: { p_topic_id: string }; Returns: Json }
      get_legacy_articles_awaiting_simplification: {
        Args: { p_topic_id: string }
        Returns: number
      }
      get_multitenant_articles_awaiting_simplification: {
        Args: { p_topic_id: string }
        Returns: number
      }
      get_my_usage: { Args: Record<PropertyKey, never>; Returns: Json }
      get_popular_stories_by_period: {
        Args: { p_topic_id: string }
        Returns: {
          period_type: string
          rank_position: number
          story_id: string
          swipe_count: number
        }[]
      }
      get_public_event_themes: { Args: { p_topic_id: string }; Returns: Json }
      get_public_slides_for_stories: {
        Args: { p_story_ids: string[] }
        Returns: {
          content: string
          id: string
          slide_number: number
          story_id: string
          word_count: number
        }[]
      }
      get_public_story_by_slug_and_id: {
        Args: { p_slug: string; p_story_id: string }
        Returns: Json
      }
      get_public_topic_feed: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_sort_by?: string
          topic_slug_param: string
        }
        Returns: {
          article_author: string
          article_published_at: string
          article_title: string
          article_url: string
          display_date: string
          slide_alt_text: string
          slide_content: string
          slide_id: string
          slide_number: number
          slide_word_count: number
          source_canonical_domain: string
          source_name: string
          story_cover_illustration_url: string
          story_created_at: string
          story_id: string
          story_slug: string
          story_status: string
          story_title: string
          story_tone: string
          story_updated_at: string
          topic_article_id: string
        }[]
      }
      get_published_stories_for_sitemap: {
        Args: Record<PropertyKey, never>
        Returns: {
          story_id: string
          title: string
          topic_slug: string
          updated_at: string
        }[]
      }
      get_queue_items_unified: {
        Args: { p_topic_id?: string }
        Returns: {
          ai_provider: string
          article_id: string
          created_at: string
          id: string
          shared_content_id: string
          slidetype: string
          source_type: string
          status: string
          title: string
          tone: Database["public"]["Enums"]["tone_type"]
          topic_article_id: string
          writing_style: string
        }[]
      }
      get_safe_public_topic_info: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          description: string
          id: string
          is_active: boolean
          is_public: boolean
          name: string
          region: string
          slug: string
          topic_type: string
        }[]
      }
      get_safe_public_topics: {
        Args: Record<PropertyKey, never>
        Returns: {
          created_at: string
          description: string
          id: string
          name: string
          region: string
          slug: string
          topic_type: string
        }[]
      }
      get_shadow_usage_summary: {
        Args: { p_days?: number }
        Returns: {
          actor: string
          credits: number
          events: number
          kind: string
          payer_id: string
          stories: number
          topic_id: string
          topic_name: string
        }[]
      }
      get_site_stats: { Args: { _days?: number }; Returns: Json }
      get_site_visitor_stats: {
        Args: { p_user_id: string }
        Returns: {
          today_visitors: number
          topic_id: string
          total_pageviews: number
          week_visitors: number
        }[]
      }
      get_source_health_stats: {
        Args: { p_topic_id: string }
        Returns: {
          articles_last_7_days: number
          consecutive_failures: number
          last_success_at: string
          source_id: string
          source_name: string
          success_rate: number
        }[]
      }
      get_source_topics: {
        Args: { p_source_id: string }
        Returns: {
          is_active: boolean
          region: string
          source_config: Json
          topic_id: string
          topic_name: string
          topic_type: string
        }[]
      }
      get_stories_unified:
        | {
            Args: { p_topic_id?: string }
            Returns: {
              article_id: string
              audience_expertise: string
              author: string
              cover_illustration_prompt: string
              cover_illustration_url: string
              created_at: string
              id: string
              illustration_generated_at: string
              is_published: boolean
              shared_content_id: string
              slides: Json
              slides_count: number
              slidetype: string
              source_type: string
              source_url: string
              status: string
              title: string
              tone: string
              topic_article_id: string
              updated_at: string
              word_count: number
              writing_style: string
            }[]
          }
        | {
            Args: {
              p_limit?: number
              p_offset?: number
              p_status?: string
              p_topic_id: string
            }
            Returns: {
              article_id: string
              author: string
              cover_illustration_prompt: string
              cover_illustration_url: string
              created_at: string
              id: string
              is_published: boolean
              publication_name: string
              quality_score: number
              shared_content_id: string
              slides: Json
              source_url: string
              status: string
              title: string
              topic_article_id: string
              updated_at: string
              word_count: number
            }[]
          }
      get_story_reaction_counts: {
        Args: { p_story_id: string; p_user_id?: string; p_visitor_id?: string }
        Returns: {
          thumbs_down: number
          thumbs_up: number
          user_reaction: string
        }[]
      }
      get_story_reaction_counts_batch: {
        Args: {
          p_story_ids: string[]
          p_user_id?: string
          p_visitor_id?: string
        }
        Returns: {
          story_id: string
          thumbs_down: number
          thumbs_up: number
          user_reaction: string
        }[]
      }
      get_story_swipe_stats: {
        Args: { p_story_id: string }
        Returns: {
          discard_count: number
          like_count: number
          total_count: number
        }[]
      }
      get_subscriber_leaderboard: {
        Args: { p_topic_id: string }
        Returns: {
          best_streak: number
          display_name: string
          like_count: number
          total_swipes: number
        }[]
      }
      get_subscriber_score: {
        Args: { p_email: string; p_topic_id: string }
        Returns: {
          best_streak: number
          like_count: number
          sessions_played: number
          total_swipes: number
        }[]
      }
      get_subscriber_status: {
        Args: { p_token: string; p_topic_id: string }
        Returns: {
          email: string
          email_verified: boolean
          notification_type: string
        }[]
      }
      get_swipe_insights: {
        Args: { p_topic_id: string }
        Returns: {
          approval_rate: number
          bottom_stories: Json
          top_stories: Json
          total_discards: number
          total_likes: number
          total_readers: number
        }[]
      }
      get_swipe_mode_stories: {
        Args: { p_limit?: number; p_topic_id: string; p_user_id?: string }
        Returns: {
          author: string
          cover_illustration_url: string
          created_at: string
          published_at: string
          slides: Json
          source_url: string
          story_id: string
          title: string
        }[]
      }
      get_topic_articles_multi_tenant: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_status?: string
          p_topic_id: string
        }
        Returns: {
          author: string
          body: string
          canonical_url: string
          content_checksum: string
          content_quality_score: number
          created_at: string
          id: string
          image_url: string
          import_metadata: Json
          keyword_matches: string[]
          language: string
          last_seen_at: string
          normalized_url: string
          originality_confidence: number
          processing_status: string
          published_at: string
          regional_relevance_score: number
          shared_content_id: string
          source_domain: string
          source_id: string
          title: string
          topic_id: string
          updated_at: string
          url: string
          word_count: number
        }[]
      }
      get_topic_coverage_mix: {
        Args: { p_topic_id: string }
        Returns: {
          category_name: string
          current_count: number
          previous_count: number
        }[]
      }
      get_topic_daily_flow: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          day: string
          gathered: number
          published: number
        }[]
      }
      get_topic_engagement_averages: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          avg_carousel_swipes: number
          avg_final_slides_seen: number
          avg_stories_engaged: number
          play_mode_visitors_week: number
          total_completed: number
          total_source_clicks: number
          total_stories_engaged: number
          total_visitors: number
        }[]
      }
      get_topic_engagement_stats: {
        Args: { p_topic_id: string }
        Returns: {
          notifications_enabled: number
          pwa_installs: number
        }[]
      }
      get_topic_event_clusters: {
        Args: { p_topic_id: string }
        Returns: {
          accent_color: string
          art_category: string
          art_image_url: string
          id: string
          name: string
          pinned: boolean
          status: string
          tags: string[]
          upcoming: number
        }[]
      }
      get_topic_events: {
        Args: { topic_id_param: string }
        Returns: {
          category: string
          description: string
          end_date: string
          end_time: string
          event_type: string
          id: string
          location: string
          price: string
          rank_position: number
          source_name: string
          source_url: string
          start_date: string
          start_time: string
          title: string
        }[]
      }
      get_topic_events_feed: {
        Args: { p_limit?: number; p_offset?: number; p_topic_id: string }
        Returns: {
          description: string
          event_type: string
          id: string
          image_path: string
          is_free: boolean
          location: string
          more_sources: Json
          price: string
          source_name: string
          source_url: string
          start_date: string
          start_time: string
          title: string
        }[]
      }
      get_topic_filter_options: {
        Args: { p_topic_slug: string }
        Returns: {
          count: number
          filter_type: string
          filter_value: string
        }[]
      }
      get_topic_id_by_slug: { Args: { topic_slug: string }; Returns: string }
      get_topic_install_count: { Args: { p_topic_id: string }; Returns: number }
      get_topic_install_stats: {
        Args: { p_topic_id: string }
        Returns: {
          installs_this_week: number
          installs_total: number
        }[]
      }
      get_topic_interaction_stats: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          articles_swiped: number
          share_clicks: number
          total_swipes: number
        }[]
      }
      get_topic_live_readers: {
        Args: { p_topic_id: string }
        Returns: {
          readers_last_hour: number
          readers_today: number
        }[]
      }
      get_topic_own_stories: {
        Args: { p_topic_id: string }
        Returns: {
          own_mode: string
          source_name: string
          story_id: string
        }[]
      }
      get_topic_pin: {
        Args: { p_topic_id: string }
        Returns: {
          pinned_until: string
          story_id: string
        }[]
      }
      get_topic_pinned_stories: {
        Args: { p_topic_id: string }
        Returns: {
          cover_url: string
          pinned_until: string
          slug: string
          source_name: string
          story_id: string
          title: string
        }[]
      }
      get_topic_pulse: {
        Args: { p_story_ids?: string[]; p_topic_id: string }
        Returns: Json
      }
      get_topic_quiz_stats: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          correct_rate: number
          quiz_responses_count: number
        }[]
      }
      get_topic_readership: { Args: { p_topic_id: string }; Returns: Json }
      get_topic_registrant_stats: {
        Args: { p_topic_id: string }
        Returns: {
          registrants_this_week: number
          registrants_total: number
        }[]
      }
      get_topic_rising_terms: {
        Args: { p_topic_id: string }
        Returns: {
          baseline_count: number
          recent_count: number
          term: string
        }[]
      }
      get_topic_social: { Args: { p_topic_id: string }; Returns: Json }
      get_topic_social_items: {
        Args: { p_topic_id: string }
        Returns: {
          account_handle: string
          account_name: string
          external_id: string
          id: string
          linked_url: string
          platform: string
          published_at: string
          thumbnail_url: string
          title: string
          url: string
        }[]
      }
      get_topic_social_links: {
        Args: { p_topic_id: string }
        Returns: {
          added_at: string
          external_id: string
          headline: string
          id: string
          kind: string
          platform: string
          posted_by: string
          url: string
          yt_thumbnail_url: string
          yt_title: string
        }[]
      }
      get_topic_social_links_desk: {
        Args: { p_topic_id: string }
        Returns: Json
      }
      get_topic_source_periods: {
        Args: { p_topic_id: string }
        Returns: {
          kind: string
          m: number
          source_id: string
          w: number
          y: number
        }[]
      }
      get_topic_source_rhythm: {
        Args: { p_topic_id: string }
        Returns: {
          added_at: string
          arrival_days: string[]
          last_arrival_at: string
          last7: number[]
          source_id: string
        }[]
      }
      get_topic_source_stats: {
        Args: { p_topic_id: string }
        Returns: {
          canonical_domain: string
          feed_url: string
          is_active: boolean
          is_gathering: boolean
          last_story_date: string
          source_id: string
          source_name: string
          stories_published_7d: number
          stories_published_total: number
        }[]
      }
      get_topic_source_value: {
        Args: { p_topic_id: string }
        Returns: {
          added_at: string
          credits: number
          deepseek_calls: number
          first_check: Json
          is_active: boolean
          kept: number
          kind: string
          last_ai_pages: number
          last_error: string
          last_method: string
          last_new_at: string
          listing: boolean
          needs_review: boolean
          quiet_reads: number
          reads: Json
          source_id: string
        }[]
      }
      get_topic_sources: {
        Args: { p_topic_id: string }
        Returns: {
          articles_scraped: number
          canonical_domain: string
          consecutive_failures: number
          credibility_score: number
          feed_url: string
          is_active: boolean
          last_failure_reason: string
          last_scraped_at: string
          scrape_frequency_hours: number
          scraping_method: string
          source_config: Json
          source_id: string
          source_name: string
          source_type: string
          success_rate: number
        }[]
      }
      get_topic_stories: {
        Args: {
          p_limit?: number
          p_offset?: number
          p_sort_by?: string
          p_topic_slug: string
        }
        Returns: {
          article_author: string
          article_id: string
          article_published_at: string
          article_title: string
          author: string
          created_at: string
          id: string
          slides: Json
          story_type: string
          title: string
          updated_at: string
        }[]
      }
      get_topic_stories_with_keywords: {
        Args: {
          p_keyword_filters?: string[]
          p_limit?: number
          p_offset?: number
          p_source_filters?: string[]
          p_topic_id: string
        }
        Returns: {
          article_author: string
          article_published_at: string
          article_source_id: string
          article_source_url: string
          article_title: string
          matched_keywords: string[]
          shared_content_id: string
          slide_alt_text: string
          slide_content: string
          slide_id: string
          slide_number: number
          slide_word_count: number
          source_canonical_domain: string
          source_name: string
          story_animated_illustration_url: string
          story_audience_expertise: string
          story_cover_illustration_url: string
          story_created_at: string
          story_id: string
          story_is_published: boolean
          story_slug: string
          story_status: string
          story_title: string
          story_tone: string
          story_updated_at: string
          story_writing_style: string
          topic_article_id: string
        }[]
      }
      get_topic_visitor_breakdown: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: {
          return_rate_pct: number
          today_new: number
          today_returning: number
          total_unique: number
          week_new: number
          week_returning: number
        }[]
      }
      get_topic_visitor_stats: {
        Args: { p_topic_id: string }
        Returns: {
          play_mode_visits_week: number
          visits_this_week: number
          visits_today: number
        }[]
      }
      get_topic_whats_on: {
        Args: { p_topic_id: string }
        Returns: {
          description: string
          id: string
          location: string
          more_sources: Json
          source_name: string
          source_url: string
          start_date: string
          start_time: string
          title: string
        }[]
      }
      get_user_dashboard_stats: {
        Args: { p_user_id: string }
        Returns: {
          articles_disliked: number
          articles_in_arrivals: number
          articles_liked: number
          avg_carousel_swipes: number
          avg_final_slides_seen: number
          avg_stories_engaged: number
          installs_this_week: number
          installs_total: number
          play_mode_visits_week: number
          quiz_responses_count: number
          registrants_this_week: number
          registrants_total: number
          share_clicks: number
          source_clicks: number
          stories_published_week: number
          topic_id: string
          visits_last_week: number
          visits_this_week: number
          visits_today: number
        }[]
      }
      get_widget_social_proof: {
        Args: { p_story_ids?: string[]; p_topic_id: string }
        Returns: Json
      }
      grant_user_credits: {
        Args: {
          p_amount: number
          p_description?: string
          p_expires_at?: string
          p_grant_type: string
          p_metadata?: Json
          p_source_key: string
          p_user_id: string
        }
        Returns: Json
      }
      has_pro_access: { Args: { p_user_id: string }; Returns: boolean }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hold_slack_send: { Args: { p_id: string }; Returns: boolean }
      increment_short_link_clicks: {
        Args: { link_code: string }
        Returns: undefined
      }
      is_agency_feed_member: { Args: { p_topic: string }; Returns: boolean }
      is_agency_member: {
        Args: { p_admin_only?: boolean; p_agency: string }
        Returns: boolean
      }
      is_feature_enabled: { Args: { flag_name: string }; Returns: boolean }
      is_internal_or_admin: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      is_story_published: { Args: { p_story_id: string }; Returns: boolean }
      is_story_visible: { Args: { story_updated_at: string }; Returns: boolean }
      is_test_visitor: { Args: { p_visitor_id: string }; Returns: boolean }
      kick_slack_queue: { Args: Record<PropertyKey, never>; Returns: undefined }
      log_drip_feed_event: {
        Args: {
          p_details?: Json
          p_event_type: string
          p_story_id?: string
          p_topic_id: string
        }
        Returns: undefined
      }
      log_error_ticket: {
        Args: {
          p_context_data?: Json
          p_error_code?: string
          p_error_details: string
          p_severity?: string
          p_source_info: Json
          p_stack_trace?: string
          p_ticket_type: string
        }
        Returns: string
      }
      log_event: {
        Args: {
          p_context?: Json
          p_function_name?: string
          p_level: string
          p_message: string
        }
        Returns: string
      }
      london_today: { Args: Record<PropertyKey, never>; Returns: string }
      manual_gather_cooldown: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      mark_desk_looked: { Args: { p_topic_id: string }; Returns: undefined }
      mcp_studio_account: { Args: Record<PropertyKey, never>; Returns: Json }
      mcp_studio_call: {
        Args: { p_client_id: string; p_tool: string }
        Returns: boolean
      }
      mcp_studio_feeds: {
        Args: Record<PropertyKey, never>
        Returns: {
          autopilot: boolean
          broken_sources: number
          health: string
          health_reason: string
          id: string
          last_story_at: string
          name: string
          owner_action: string
          owner_pro: boolean
          slug: string
          sources_count: number
          stories_this_week: number
        }[]
      }
      mcp_studio_health: { Args: Record<PropertyKey, never>; Returns: Json }
      mcp_studio_record_grant: {
        Args: { p_client_id: string; p_client_name: string; p_version: number }
        Returns: undefined
      }
      mcp_studio_result: {
        Args: { p_outcome: string; p_tool: string; p_topic_id: string }
        Returns: undefined
      }
      mcp_studio_usage: {
        Args: { p_days?: number; p_topic_id: string }
        Returns: Json
      }
      mcp_studio_write: {
        Args: {
          p_client_id: string
          p_credits?: number
          p_tool: string
          p_topic_id?: string
        }
        Returns: Json
      }
      migrate_articles_to_multi_tenant: {
        Args: { p_limit?: number }
        Returns: Json
      }
      my_agencies: {
        Args: Record<PropertyKey, never>
        Returns: {
          agency_id: string
          name: string
          role: string
        }[]
      }
      normalize_url: { Args: { input_url: string }; Returns: string }
      normalize_url_enhanced: { Args: { input_url: string }; Returns: string }
      populate_topic_sources_from_existing: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      publish_own_as_written: {
        Args: { p_topic_article_id: string }
        Returns: string
      }
      queue_multi_tenant_article:
        | {
            Args: {
              p_ai_provider?: string
              p_shared_content_id: string
              p_slidetype?: string
              p_tone?: Database["public"]["Enums"]["tone_type"]
              p_writing_style?: string
            }
            Returns: string
          }
        | {
            Args: {
              p_ai_provider?: string
              p_shared_content_id: string
              p_slidetype?: string
              p_tone?: Database["public"]["Enums"]["tone_type"]
              p_topic_article_id: string
              p_writing_style?: string
            }
            Returns: string
          }
      reader_can_access_feed: { Args: { p_topic_id: string }; Returns: boolean }
      record_discount_voucher_use: {
        Args: {
          p_email: string
          p_promotion_code_id: string
          p_session_id: string
          p_user_id: string
        }
        Returns: Json
      }
      record_event_click: {
        Args: { p_event_id: string; p_kind?: string; p_visitor_id: string }
        Returns: undefined
      }
      record_feed_visit: {
        Args: {
          p_page_type?: string
          p_referrer?: string
          p_topic_id: string
          p_user_agent?: string
          p_visitor_id: string
        }
        Returns: undefined
      }
      record_link_arrival: {
        Args: { p_feed: string; p_tag: string; p_visitor_id: string }
        Returns: undefined
      }
      record_newsletter_signup_attempt: {
        Args: { p_email_hash: string; p_ip_hash?: string }
        Returns: undefined
      }
      record_story_interaction: {
        Args: {
          p_interaction_type: string
          p_referrer?: string
          p_share_platform?: string
          p_slide_index?: number
          p_story_id: string
          p_topic_id: string
          p_user_agent?: string
          p_visitor_id: string
        }
        Returns: undefined
      }
      record_story_views: {
        Args: { p_items: Json; p_topic_id: string; p_visitor_id: string }
        Returns: number
      }
      record_usage_alerts: {
        Args: { p_user: string }
        Returns: {
          metric: string
          threshold: number
        }[]
      }
      redeem_free_access_voucher: {
        Args: { p_code: string; p_email: string; p_user_id: string }
        Returns: Json
      }
      refresh_ai_provider_daily: {
        Args: { p_deepseek_balance?: number }
        Returns: undefined
      }
      release_credit_reservation: {
        Args: {
          p_idempotency_key: string
          p_reason?: string
          p_user_id: string
        }
        Returns: Json
      }
      release_feed_idea: { Args: { p_visitor: string }; Returns: undefined }
      release_story_illustration: {
        Args: { p_claim_id: string; p_story_id: string }
        Returns: undefined
      }
      remove_source_from_topic: {
        Args: { p_source_id: string; p_topic_id: string }
        Returns: boolean
      }
      report_social_item: { Args: { p_item_id: string }; Returns: boolean }
      report_social_link: { Args: { p_link_id: string }; Returns: boolean }
      request_manual_gather: { Args: { p_topic_id: string }; Returns: Json }
      request_manual_source_gather: {
        Args: {
          p_source_id: string
          p_source_kind?: string
          p_topic_id: string
        }
        Returns: Json
      }
      rescore_articles_for_topic: {
        Args: { p_topic_id: string }
        Returns: undefined
      }
      reserve_source_heal_firecrawl: {
        Args: { p_attempt: string }
        Returns: boolean
      }
      reserve_user_credits: {
        Args: {
          p_amount: number
          p_description?: string
          p_idempotency_key: string
          p_story_id?: string
          p_user_id: string
        }
        Returns: Json
      }
      reset_stalled_processing: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      reset_stalled_stories: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
      resolve_feed_slug: { Args: { p_slug: string }; Returns: string }
      restore_topic_from_backup: {
        Args: { p_backup_id: string }
        Returns: Json
      }
      retag_topic_events: {
        Args: { p_category: string; p_event_ids: string[]; p_topic_id: string }
        Returns: number
      }
      return_story_to_review: { Args: { p_story_id: string }; Returns: Json }
      reverse_user_topup: {
        Args: {
          p_credits: number
          p_note?: string
          p_ref: string
          p_source_key: string
          p_user_id: string
        }
        Returns: Json
      }
      revoke_feed_api_token: {
        Args: { p_topic_id: string }
        Returns: undefined
      }
      run_nightly_topic_backups: {
        Args: Record<PropertyKey, never>
        Returns: Json
      }
      safe_cleanup_inactive_sources: {
        Args: Record<PropertyKey, never>
        Returns: {
          deleted_count: number
          message: string
        }[]
      }
      save_event_editorial: {
        Args: {
          p_event_id: string
          p_key: string
          p_kind: string
          p_language: string
          p_value: Json
        }
        Returns: undefined
      }
      save_feed_editorial_profile: {
        Args: { p_topic_id: string; p_values: Json }
        Returns: Json
      }
      set_event_category: {
        Args: { p_category: string; p_event_id: string }
        Returns: number
      }
      set_event_cluster_look: {
        Args: {
          p_accent_color: string
          p_art_category: string
          p_art_image_url: string
          p_cluster_id: string
          p_pinned: boolean
        }
        Returns: undefined
      }
      set_event_cluster_status: {
        Args: { p_cluster_id: string; p_status: string }
        Returns: undefined
      }
      set_event_source_auto_publish: {
        Args: { p_on: boolean; p_source_id: string }
        Returns: number
      }
      set_feed_api_photos: {
        Args: { p_on: boolean; p_topic_id: string }
        Returns: undefined
      }
      set_feed_handle: {
        Args: { p_slug: string; p_topic_id: string }
        Returns: string
      }
      set_my_daily_credit_cap: { Args: { p_cap: number }; Returns: number }
      set_pause_free_automation: { Args: { p_on: boolean }; Returns: boolean }
      set_smaller_picture_references: {
        Args: { p_on: boolean }
        Returns: undefined
      }
      set_social_item_status: {
        Args: { p_item_id: string; p_status: string }
        Returns: boolean
      }
      set_social_link_status: {
        Args: { p_action: string; p_link_id: string }
        Returns: boolean
      }
      set_social_source_active: {
        Args: { p_active: boolean; p_source_id: string }
        Returns: boolean
      }
      set_story_pin: {
        Args: { p_hours: number; p_story_id: string; p_topic_id: string }
        Returns: string
      }
      set_topic_distribution: {
        Args: { p_enabled: boolean; p_field: string; p_topic_id: string }
        Returns: Json
      }
      set_topic_event_visibility: {
        Args: { p_action: string; p_event_id: string }
        Returns: number
      }
      settle_credit_reservation: {
        Args: { p_idempotency_key: string; p_user_id: string }
        Returns: Json
      }
      show_limit: { Args: Record<PropertyKey, never>; Returns: number }
      show_trgm: { Args: { "": string }; Returns: string[] }
      smaller_picture_references: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      snapshot_sentiment_keywords: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      story_stop_scores: {
        Args: { p_since: string; p_topic_id: string }
        Returns: {
          expected_rate: number
          qualifies: boolean
          score: number
          seen: number
          stop_rate: number
          story_id: string
          swipe_rate: number
        }[]
      }
      test_rss_import: { Args: { p_source_name?: string }; Returns: Json }
      test_search_functionality: {
        Args: { p_search_term?: string }
        Returns: {
          article_id: string
          relevance_score: number
          title: string
        }[]
      }
      topic_engagement: {
        Args: {
          p_from: string
          p_since?: string
          p_to?: string
          p_topic_id: string
          p_with_pauses?: boolean
        }
        Returns: {
          dy: string
          sid: string
          signal: string
          vid: string
        }[]
      }
      topic_excluded_visitors: {
        Args: { p_topic_id: string }
        Returns: {
          vid: string
        }[]
      }
      topic_has_active_signups: {
        Args: { p_topic_id: string }
        Returns: boolean
      }
      topic_home_screen_stats: { Args: { p_topic_id: string }; Returns: Json }
      topic_reader_events: {
        Args: { p_topic_id: string }
        Returns: {
          id: string
          start_date: string
          start_time: string
          title: string
        }[]
      }
      topic_reader_metrics: {
        Args: { p_from: string; p_to?: string; p_topic_id: string }
        Returns: {
          readers: number
          reads: number
          sent_to_sources: number
          shares: number
          signups: number
        }[]
      }
      topic_reading_now: { Args: { p_topic_id: string }; Returns: number }
      topic_reads: {
        Args: { p_from: string; p_to?: string; p_topic_id: string }
        Returns: {
          dy: string
          sid: string
          vid: string
        }[]
      }
      update_cron_schedules: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
      update_scheduler_setting: {
        Args: { p_setting_key: string; p_setting_value: Json }
        Returns: boolean
      }
      update_source_health_metrics: {
        Args: {
          p_error_message?: string
          p_response_time_ms?: number
          p_source_id: string
          p_success: boolean
        }
        Returns: undefined
      }
      upsert_story_reaction: {
        Args: {
          p_story_id: string
          p_swipe_type: string
          p_topic_id: string
          p_user_id?: string
          p_visitor_id: string
        }
        Returns: {
          thumbs_down: number
          thumbs_up: number
          user_reaction: string
        }[]
      }
      upsert_subscriber_score: {
        Args: {
          p_best_streak: number
          p_like_count: number
          p_token: string
          p_topic_id: string
          p_total_swipes: number
        }
        Returns: undefined
      }
      user_has_region_access: {
        Args: { check_region: string }
        Returns: boolean
      }
      user_has_topic_access: {
        Args: { p_required_role?: string; p_topic_id: string }
        Returns: boolean
      }
      verify_search_sync_secret: {
        Args: { p_secret: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "user" | "superadmin"
      audience_expertise: "beginner" | "intermediate" | "expert"
      illustration_style_enum:
        | "editorial_illustrative"
        | "editorial_photographic"
        | "cartoon"
        | "bw_editorial_photo"
        | "anime"
        | "illustrated_icon"
        | "satirical"
      mp_detection_confidence: "high" | "medium" | "low"
      tone_type:
        | "formal"
        | "conversational"
        | "engaging"
        | "satirical"
        | "rhyming_couplet"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      app_role: ["admin", "user", "superadmin"],
      audience_expertise: ["beginner", "intermediate", "expert"],
      illustration_style_enum: [
        "editorial_illustrative",
        "editorial_photographic",
        "cartoon",
        "bw_editorial_photo",
        "anime",
        "illustrated_icon",
        "satirical",
      ],
      mp_detection_confidence: ["high", "medium", "low"],
      tone_type: [
        "formal",
        "conversational",
        "engaging",
        "satirical",
        "rhyming_couplet",
      ],
    },
  },
} as const
