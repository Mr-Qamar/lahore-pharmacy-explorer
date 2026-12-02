import { useState } from 'react';
import { Eye, EyeOff, Lock, Map, User } from 'lucide-react';
import { supabase, usernameToAdminEmail } from '../lib/supabaseClient';

/**
 * Full-screen main-page authentication gate backed by Supabase Auth.
 */
export function LoginScreen() {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setError(null);

    const email = usernameToAdminEmail(username);
    if (!email || !password) {
      setError('Enter both username and password.');
      return;
    }

    setLoading(true);
    try {
      const { data, error: signInErr } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (signInErr) {
        setError('Invalid username or password.');
        return;
      }

      if (data.user?.app_metadata?.role !== 'admin') {
        await supabase.auth.signOut();
        setError('Access denied for this account.');
      }
    } catch {
      setError('Unable to reach authentication service.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen supports-[min-height:100dvh]:min-h-[100dvh] w-full bg-gis-bg text-gis-text flex items-center justify-center p-4 safe-pb relative overflow-hidden">
      {/* Subtle radial backdrop glow */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(59,130,246,0.14),transparent_55%)]" />

      <div className="relative w-full max-w-md bg-gis-panel border border-gis-border rounded-2xl shadow-2xl p-6 sm:p-7 space-y-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gis-accent flex items-center justify-center shadow-lg shadow-blue-900/30 shrink-0">
            <Map size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white leading-tight">
              Lahore Pharmacy Coverage Explorer
            </h1>
            <p className="text-xs text-gis-muted mt-0.5">
              Sign in with your administrator credentials to access the live map
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="login-username" className="block text-xs font-medium text-gis-muted mb-1.5">
              Username
            </label>
            <div className="relative">
              <User size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gis-muted" />
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full bg-gis-bg border border-gis-border rounded-xl pl-9 pr-3 py-2.5 text-sm text-white placeholder:text-gis-muted/60 focus:border-gis-accent outline-none transition-colors"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="login-password" className="block text-xs font-medium text-gis-muted mb-1.5">
              Password
            </label>
            <div className="relative">
              <Lock size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-gis-muted" />
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full bg-gis-bg border border-gis-border rounded-xl pl-9 pr-10 py-2.5 text-sm text-white placeholder:text-gis-muted/60 focus:border-gis-accent outline-none transition-colors"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-gis-muted hover:text-white transition-colors"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-red-500/10 border border-red-500/40 px-3 py-2 text-xs text-red-300 font-medium">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-gis-accent hover:bg-blue-600 disabled:opacity-60 text-white font-semibold text-sm py-2.5 rounded-xl shadow-lg shadow-blue-900/30 transition-all cursor-pointer active:scale-[0.99]"
          >
            {loading ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
}
