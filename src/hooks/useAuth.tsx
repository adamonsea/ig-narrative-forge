
import React, { createContext, useContext, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { User, Session } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { clearSupabaseAuthStorage } from '@/lib/authStorage';
import { clearDeskSnapshots } from '@/lib/deskCache';
interface AuthContextType {
  user: User | null;
  session: Session | null;
  userRole: 'superadmin' | 'admin' | 'user' | null;
  loading: boolean;
  signUp: (email: string, password: string) => Promise<{ error: any }>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  signInWithMagicLink: (email: string, displayName?: string | undefined, redirectTo?: string) => Promise<{ error: any }>;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isProductOwner: boolean;
}

const AuthContext = createContext<AuthContextType>({} as AuthContextType);

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [userRole, setUserRole] = useState<'superadmin' | 'admin' | 'user' | null>(null);
  const [loading, setLoading] = useState(true);
  const { toast } = useToast();

  const fetchUserRole = async (userId: string) => {
    try {
      const { data, error } = await supabase
        .from('user_roles')
        .select('role')
        .eq('user_id', userId)
        .maybeSingle();
      
      if (error) {
        console.error('Error fetching user role:', error);
        return 'user';
      }
      
      return data?.role || 'user';
    } catch (error) {
      console.error('Error fetching user role:', error);
      return 'user';
    }
  };

  useEffect(() => {
    const handleAuthFailure = (reason: string, err?: unknown) => {
      console.error(`[Auth] ${reason}`, err);

      // Prevent repeated refresh attempts when the network/auth endpoint is unreachable
      try {
        (supabase.auth as any).stopAutoRefresh?.();
      } catch {
        // ignore
      }

      // Clear any in-memory session inside the client (best-effort)
      setTimeout(() => {
        try {
          (supabase.auth as any).signOut?.({ scope: 'local' })?.catch?.(() => undefined);
        } catch {
          // ignore
        }
      }, 0);

      cleanupAuthState();
      setSession(null);
      setUser(null);
      setUserRole(null);
      setLoading(false);
      toast({
        title: "Authentication issue",
        description: "We couldn't reach the login service (network error). Please sign in again.",
        variant: "destructive",
      });
    };

    // Set up auth state listener
    let lastUid: string | null | undefined;
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        console.log('Auth state changed:', event, session?.user?.id);

        const eventName = event as unknown as string;
        if (eventName === 'TOKEN_REFRESH_FAILED') {
          handleAuthFailure('Token refresh failed');
          return;
        }

        // A different (or no) account: forget the last-seen Desk lists.
        const nextUid = session?.user?.id ?? null;
        if (eventName === 'SIGNED_OUT' || (lastUid !== undefined && lastUid !== nextUid)) clearDeskSnapshots();
        lastUid = nextUid;

        // Agency invites link only to a confirmed email, on sign-in.
        if (session?.user && (eventName === 'SIGNED_IN' || eventName === 'INITIAL_SESSION')) {
          setTimeout(() => { void (supabase.rpc as any)('agency_claim_invites').then(() => undefined, () => undefined); }, 0);
        }

        // Update state synchronously
        setSession(session);
        setUser(session?.user ?? null);
        setLoading(false);

        // Defer role fetching to avoid deadlocks
        if (session?.user) {
          setTimeout(() => {
            fetchUserRole(session.user.id).then(role => {
              console.log('User role fetched:', role);
              setUserRole(role);
            });
          }, 0);
        } else {
          setUserRole(null);
        }
      }
    );

    // Get initial session
    (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) throw error;

        console.log('Initial session:', data.session?.user?.id);
        setSession(data.session);
        setUser(data.session?.user ?? null);

        if (data.session?.user) {
          setTimeout(() => {
            fetchUserRole(data.session!.user.id).then(role => {
              console.log('Initial role fetched:', role);
              setUserRole(role);
            });
          }, 0);
        }
      } catch (err) {
        handleAuthFailure('Initial session fetch failed', err);
      } finally {
        setLoading(false);
      }
    })();

    return () => subscription.unsubscribe();
  }, [toast]);

  const signUp = async (email: string, password: string) => {
    const redirectUrl = `${window.location.origin}/`;
    
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        emailRedirectTo: redirectUrl
      }
    });

    if (error) {
      toast({
        title: "Sign Up Error",
        description: error.message,
        variant: "destructive",
      });
    } else {
      toast({
        title: "Success!",
        description: "Please check your email to verify your account.",
      });
    }

    return { error };
  };

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) {
      toast({
        title: "Sign In Error",
        description: error.message,
        variant: "destructive",
      });
    }

    return { error };
  };

  const cleanupAuthState = () => {
    clearSupabaseAuthStorage();
  };

  const signOut = async () => {
    try {
      // Clean up auth state first
      cleanupAuthState();
      
      // Attempt global sign out (with fallback if it fails)
      try {
        await supabase.auth.signOut({ scope: 'global' });
      } catch (err) {
        // Continue even if this fails - we already cleaned up locally
        console.log('Global sign out failed, but local cleanup completed');
      }
      
      // Clear our local state
      setSession(null);
      setUser(null);
      setUserRole(null);
      
      // Force page reload for a clean state
      window.location.href = '/auth';
    } catch (error: any) {
      // Even if sign out fails, clean up and redirect
      console.error('Sign out error:', error);
      cleanupAuthState();
      setSession(null);
      setUser(null);
      setUserRole(null);
      
      toast({
        title: "Signed Out",
        description: "You have been signed out successfully.",
      });
      
      // Force redirect anyway
      window.location.href = '/auth';
    }
  };

  const signInWithMagicLink = async (email: string, displayName?: string | undefined, redirectTo?: string) => {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: redirectTo ? `${window.location.origin}${redirectTo}` : `${window.location.origin}/`,
          ...(displayName ? { data: { display_name: displayName } } : {})
        }
      });

      return { error };
    } catch (error: any) {
      return { error };
    }
  };

  const value = {
    user,
    session,
    userRole,
    loading,
    signUp,
    signIn,
    signOut,
    signInWithMagicLink,
    isAdmin: userRole === 'admin' || userRole === 'superadmin',
    isSuperAdmin: userRole === 'superadmin',
    isProductOwner: (user?.email || '').toLowerCase() === 'adamonsea@gmail.com',
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
