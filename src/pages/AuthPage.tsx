import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, getErrorMessage } from '../lib/api';
import { useApp } from '../contexts/AppContext';

export function AuthPage() {
  const navigate = useNavigate();
  const { login, register, toast } = useApp();
  const [mode, setMode] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);
    try {
      if (mode === 'login') {
        await login(email, password);
        navigate('/my-trips');
      } else if (mode === 'register') {
        await register(name, email, password);
        navigate('/my-trips');
      } else if (mode === 'forgot') {
        const res = await api.post<{ message: string; devResetToken?: string }>('/auth/forgot-password', { email });
        setMessage(res.data.message);
        if (res.data.devResetToken) {
          setResetToken(res.data.devResetToken);
          setMode('reset');
        }
      } else {
        const res = await api.post<{ message: string }>('/auth/reset-password', { token: resetToken, newPassword: password });
        toast(res.data.message, 'success');
        setMode('login');
        setPassword('');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md px-4 py-16 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h1 className="font-display text-2xl font-bold text-slate-900 dark:text-white">
          {mode === 'login'
            ? 'Sign In to TripMate AI'
            : mode === 'register'
            ? 'Create Your Account'
            : mode === 'forgot'
            ? 'Forgot Password'
            : 'Reset Password'}
        </h1>
        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Passwords are securely hashed with salted scrypt. Sessions use signed JWT tokens.
        </p>

        <div className="mt-5 flex rounded-lg bg-slate-100 p-1 text-xs font-medium dark:bg-slate-800">
          <button
            type="button"
            onClick={() => { setMode('login'); setError(null); }}
            className={`flex-1 rounded-md py-1.5 ${mode === 'login' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => { setMode('register'); setError(null); }}
            className={`flex-1 rounded-md py-1.5 ${mode === 'register' ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white' : 'text-slate-600 dark:text-slate-400'}`}
          >
            Sign Up
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-4">
          {mode === 'register' && (
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Full Name
              <input
                required
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
          )}
          {mode !== 'reset' && (
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Email Address
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
          )}
          {mode === 'reset' && (
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Reset Code
              <input
                required
                type="text"
                value={resetToken}
                onChange={(e) => setResetToken(e.target.value)}
                className="font-mono-num mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
          )}
          {mode !== 'forgot' && (
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {mode === 'reset' ? 'New Password (8+ chars)' : 'Password'}
              <input
                required
                minLength={mode === 'login' ? 1 : 8}
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
              />
            </label>
          )}

          {error && <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:bg-rose-950/60 dark:text-rose-200">{error}</p>}
          {message && <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800 dark:bg-sky-950/60 dark:text-sky-200">{message}</p>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-sky-700 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-sky-800 disabled:opacity-60"
          >
            {loading
              ? 'Please wait...'
              : mode === 'login'
              ? 'Sign In'
              : mode === 'register'
              ? 'Create Account'
              : mode === 'forgot'
              ? 'Request Reset Code'
              : 'Update Password'}
          </button>
        </form>

        {mode === 'login' && (
          <button
            type="button"
            onClick={() => setMode('forgot')}
            className="mt-4 w-full text-center text-xs text-sky-700 hover:underline dark:text-sky-400"
          >
            Forgot your password?
          </button>
        )}
      </div>
    </div>
  );
}
