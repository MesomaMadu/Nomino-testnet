import { ShieldCheck } from 'lucide-react'
import { useAuth } from '@/hooks/useAuth'

export function SignInCard({ auth }: { auth: ReturnType<typeof useAuth> }) {
  return (
    <section className="card p-6">
      <div className="flex items-center gap-2">
        <ShieldCheck size={18} />
        <h2 className="display text-xl font-semibold">Sign in</h2>
      </div>
      <p className="mt-1 text-sm text-[var(--muted)] text-pretty">
        Prove you own this wallet with a free signature. It never moves funds.
      </p>
      <button
        className="btn-primary mt-4"
        disabled={auth.status === 'signing' || auth.status === 'loading'}
        onClick={() => void auth.signIn()}
      >
        {auth.status === 'signing' ? 'Confirm in wallet...' : 'Sign in with wallet'}
      </button>
      {auth.error && <p className="mt-3 text-sm text-[var(--danger)]">{auth.error}</p>}
    </section>
  )
}
