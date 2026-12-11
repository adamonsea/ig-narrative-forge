import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from '@/lib/router-compat';
import { Button } from '@/components/ui/button';
import { CuratrLogo } from '@/components/brand/CuratrLogo';
import { useAuth } from '@/hooks/useAuth';
import { useToast } from '@/hooks/use-toast';
import { useRedeemCode } from '@/components/billing/useRedeemCode';
import { normaliseCode, savePendingCode, takePendingCode } from '@/lib/voucherRedeem';

export default function Redeem() {
  const [params] = useSearchParams();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const { redeem } = useRedeemCode();
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);
  const code = normaliseCode(params.get('code'));

  useEffect(() => {
    if (loading || started.current) return;
    if (!code) {
      setError('That link has no valid code.');
      return;
    }
    started.current = true;
    if (!user) {
      savePendingCode(code);
      navigate(`/auth?redirect=${encodeURIComponent(`/redeem?code=${code}`)}`, { replace: true });
      return;
    }
    takePendingCode();
    void redeem(code).then((outcome) => {
      if (outcome.kind === 'free_access') {
        toast({ title: outcome.message });
        navigate('/dashboard', { replace: true });
      } else if (outcome.kind === 'discount') {
        navigate(`/pricing?code=${encodeURIComponent(code)}`, { replace: true });
      } else {
        setError(outcome.message);
      }
    });
  }, [loading, user, code, redeem, navigate, toast]);

  return (
    <main className="min-h-dvh bg-[hsl(214,50%,9%)] px-6 py-10 text-white">
      <Link to="/" aria-label="Curatr home"><CuratrLogo className="text-3xl text-white" /></Link>
      <section className="mt-16 max-w-xl text-left">
        {error ? (
          <>
            <h1 className="font-display text-4xl">{error}</h1>
            <p className="mt-4 text-lg text-white/75">You can still start free and choose a plan later.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button asChild className="rounded-full"><Link to="/dashboard">Go to your feeds</Link></Button>
              <Button asChild variant="ghost" className="rounded-full border border-white/20 text-white hover:bg-white/10"><Link to="/pricing">See plans</Link></Button>
            </div>
          </>
        ) : (
          <p className="text-xl text-white/80" role="status">Checking your code…</p>
        )}
      </section>
    </main>
  );
}
