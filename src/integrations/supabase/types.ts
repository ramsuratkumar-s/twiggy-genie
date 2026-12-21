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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      api_tokens: {
        Row: {
          created_at: string
          expires_at: string
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at?: string
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          token_hash?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "api_tokens_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      cart_items: {
        Row: {
          added_at: string
          dish_id: string
          quantity: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          dish_id: string
          quantity: number
          user_id: string
        }
        Update: {
          added_at?: string
          dish_id?: string
          quantity?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cart_items_dish_id_fkey"
            columns: ["dish_id"]
            isOneToOne: false
            referencedRelation: "dishes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cart_items_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      chat_turns: {
        Row: {
          created_at: string
          id: number
          items: NonNullable<Json>
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: never
          items: NonNullable<Json>
          user_id: string
        }
        Update: {
          created_at?: string
          id?: never
          items?: NonNullable<Json>
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "chat_turns_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      dishes: {
        Row: {
          allergens: string[]
          id: string
          jain_friendly: boolean
          name: string
          prep_minutes: number
          price: number
          rating: number
          restaurant_id: string
          spice_level: number
          veg_type: string
        }
        ComputedFields: never
        Insert: {
          allergens?: string[]
          id: string
          jain_friendly: boolean
          name: string
          prep_minutes: number
          price: number
          rating: number
          restaurant_id: string
          spice_level: number
          veg_type: string
        }
        Update: {
          allergens?: string[]
          id?: string
          jain_friendly?: boolean
          name?: string
          prep_minutes?: number
          price?: number
          rating?: number
          restaurant_id?: string
          spice_level?: number
          veg_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "dishes_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
        ]
      }
      import_dishes: {
        Row: {
          allergens: string | null
          id: string | null
          jain_friendly: string | null
          name: string | null
          prep_minutes: string | null
          price: string | null
          rating: string | null
          restaurant_id: string | null
          spice_level: string | null
          veg_type: string | null
        }
        ComputedFields: never
        Insert: {
          allergens?: string | null
          id?: string | null
          jain_friendly?: string | null
          name?: string | null
          prep_minutes?: string | null
          price?: string | null
          rating?: string | null
          restaurant_id?: string | null
          spice_level?: string | null
          veg_type?: string | null
        }
        Update: {
          allergens?: string | null
          id?: string | null
          jain_friendly?: string | null
          name?: string | null
          prep_minutes?: string | null
          price?: string | null
          rating?: string | null
          restaurant_id?: string | null
          spice_level?: string | null
          veg_type?: string | null
        }
        Relationships: []
      }
      import_restaurants: {
        Row: {
          city: string | null
          cuisine: string | null
          description: string | null
          id: string | null
          is_open: string | null
          lat: string | null
          lng: string | null
          name: string | null
          open_hours: string | null
          price_band: string | null
          rating: string | null
        }
        ComputedFields: never
        Insert: {
          city?: string | null
          cuisine?: string | null
          description?: string | null
          id?: string | null
          is_open?: string | null
          lat?: string | null
          lng?: string | null
          name?: string | null
          open_hours?: string | null
          price_band?: string | null
          rating?: string | null
        }
        Update: {
          city?: string | null
          cuisine?: string | null
          description?: string | null
          id?: string | null
          is_open?: string | null
          lat?: string | null
          lng?: string | null
          name?: string | null
          open_hours?: string | null
          price_band?: string | null
          rating?: string | null
        }
        Relationships: []
      }
      order_confirmations: {
        Row: {
          cart_fingerprint: string
          consumed_at: string | null
          created_at: string
          expires_at: string
          id_hash: string
          profile_updated_at: string
          second_approval_requested_at: string | null
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          cart_fingerprint: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id_hash: string
          profile_updated_at: string
          second_approval_requested_at?: string | null
          total: number
          user_id: string
        }
        Update: {
          cart_fingerprint?: string
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id_hash?: string
          profile_updated_at?: string
          second_approval_requested_at?: string | null
          total?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_confirmations_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      orders: {
        Row: {
          address: string
          cancelled_at: string | null
          confirmation_hash: string
          eta_minutes: number
          id: string
          items: NonNullable<Json>
          lat: number
          lng: number
          placed_at: string
          restaurant_id: string
          restaurant_name: string
          status: string
          total: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          cancelled_at?: string | null
          confirmation_hash: string
          eta_minutes: number
          id: string
          items: NonNullable<Json>
          lat: number
          lng: number
          placed_at?: string
          restaurant_id: string
          restaurant_name: string
          status?: string
          total: number
          user_id: string
        }
        Update: {
          address?: string
          cancelled_at?: string | null
          confirmation_hash?: string
          eta_minutes?: number
          id?: string
          items?: NonNullable<Json>
          lat?: number
          lng?: number
          placed_at?: string
          restaurant_id?: string
          restaurant_name?: string
          status?: string
          total?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_confirmation_hash_fkey"
            columns: ["confirmation_hash"]
            isOneToOne: true
            referencedRelation: "order_confirmations"
            referencedColumns: ["id_hash"]
          },
          {
            foreignKeyName: "orders_restaurant_id_fkey"
            columns: ["restaurant_id"]
            isOneToOne: false
            referencedRelation: "restaurants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["user_id"]
          },
        ]
      }
      profiles: {
        Row: {
          address: string
          allergens: string[]
          budget: number | null
          city: string
          created_at: string
          diet: string
          display_name: string
          kind: string
          lat: number
          lng: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string
          allergens?: string[]
          budget?: number | null
          city?: string
          created_at?: string
          diet?: string
          display_name?: string
          kind?: string
          lat: number
          lng: number
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string
          allergens?: string[]
          budget?: number | null
          city?: string
          created_at?: string
          diet?: string
          display_name?: string
          kind?: string
          lat?: number
          lng?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      restaurants: {
        Row: {
          city: string
          cuisine: string
          description: string
          id: string
          is_open: boolean
          lat: number
          lng: number
          name: string
          open_hours: string
          price_band: number
          rating: number
        }
        ComputedFields: never
        Insert: {
          city: string
          cuisine: string
          description?: string
          id: string
          is_open: boolean
          lat: number
          lng: number
          name: string
          open_hours: string
          price_band: number
          rating: number
        }
        Update: {
          city?: string
          cuisine?: string
          description?: string
          id?: string
          is_open?: boolean
          lat?: number
          lng?: number
          name?: string
          open_hours?: string
          price_band?: number
          rating?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      place_order_tx: {
        Args: {
          p_conf_hash: string
          p_order: Json
          p_second_approval: boolean
          p_turn_started_at: string
          p_user: string
        }
        Returns: Json
      }
      server_now: { Args: Record<PropertyKey, never>; Returns: string }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const
