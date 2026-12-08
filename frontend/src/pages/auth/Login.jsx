import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Mail, Lock, AlertCircle, LogIn, Sparkles, Eye, Calculator, ShieldCheck } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import api from '../../services/api';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';

const Login = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isAuthenticated, checkAuth } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const error = searchParams.get('error');

  useEffect(() => {
    if (isAuthenticated) navigate('/dashboard', { replace: true });
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const em = email.trim().toLowerCase();
    if (!em) {
      setEmailError('Enter your email');
      return;
    }
    if (!password) {
      setPasswordError('Enter your password');
      return;
    }
    setEmailError('');
    setPasswordError('');
    setSubmitting(true);
    try {
      await api.post('/auth/login', { email: em, password });
      await checkAuth();
      navigate('/dashboard', { replace: true });
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Login failed';
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="animate-fadeIn">
      <div className="mb-7 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-secondary shadow-lg shadow-primary/25">
          <LogIn className="h-5 w-5 text-primary-foreground" />
        </div>
        <h1 className="font-display text-2xl font-bold tracking-tight text-foreground">Welcome back</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">Sign in to your financial workspace.</p>
        <span className="mx-auto mt-3 block h-0.5 w-10 rounded-full bg-gradient-to-r from-primary to-secondary" />
      </div>

      {error && (
        <div className="mb-5 flex items-center gap-2 rounded-xl border border-destructive/25 bg-destructive/10 p-3 text-sm text-destructive">
          <AlertCircle className="h-4 w-4 flex-none" />
          {error === 'app_not_allowed' && 'Your account is not allowed to use this app. Ask an admin.'}
          {!['app_not_allowed'].includes(error) && 'Authentication failed. Please try again.'}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="Email"
          type="email"
          placeholder="you@company.com"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailError) setEmailError('');
          }}
          error={emailError}
          icon={Mail}
          autoComplete="email"
          autoFocus
        />

        <Input
          label="Password"
          type="password"
          placeholder="Enter your password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (passwordError) setPasswordError('');
          }}
          error={passwordError}
          icon={Lock}
          autoComplete="current-password"
        />

        <Button type="submit" loading={submitting} className="mt-1 w-full" size="lg" icon={LogIn}>
          Sign in
        </Button>
      </form>

      <div className="mt-6 rounded-xl border border-border/50 bg-muted/30 p-3">
        <p className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.16em] text-muted-foreground">
          <Sparkles className="h-3 w-3 text-accent" /> Role-based workspaces
        </p>
        <div className="flex flex-wrap gap-1.5">
          {[
            { label: 'Viewer', icon: Eye, tone: 'text-cyan-600 border-cyan-500/20 bg-cyan-500/10' },
            { label: 'Accountant', icon: Calculator, tone: 'text-primary border-primary/20 bg-primary/10' },
            { label: 'Admin', icon: ShieldCheck, tone: 'text-amber-600 border-amber-500/20 bg-amber-500/10' },
          ].map(({ label, icon: Icon, tone }) => (
            <span key={label} className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold ${tone}`}>
              <Icon className="h-2.5 w-2.5" />
              {label}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-5 text-center text-[11px] leading-relaxed text-muted-foreground">
        Accounts are created by your administrator. Contact them for access.
      </p>
    </div>
  );
};

export default Login;
