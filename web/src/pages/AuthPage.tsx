import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { errorMessage } from '../api';
import { useAuth } from '../auth/AuthContext';

interface AuthPageProps {
  mode: 'login' | 'register';
}

function AuthPage({ mode }: AuthPageProps) {
  const isRegister = mode === 'register';
  const auth = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [touched, setTouched] = useState<Record<string, boolean>>({});

  const errors = {
    name: !/^[a-zA-Z]+[ ]+[a-zA-Z]+$/.test(name) ? 'Enter your first and last name.' : '',
    email: !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? 'Enter a valid email.' : '',
    password: password.length < 6 ? 'Password must be at least 6 characters.' : '',
    confirmPassword: !confirmPassword
      ? 'Please confirm your password.'
      : confirmPassword !== password
        ? 'Passwords do not match.'
        : '',
  };

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTouched({ name: true, email: true, password: true, confirmPassword: true });
    setError('');
    if (errors.email || errors.password || (isRegister && (errors.name || errors.confirmPassword))) {
      return;
    }

    setBusy(true);
    try {
      if (isRegister) {
        await auth.register(name, email, password);
        setSentTo(email);
      } else {
        await auth.login(email, password);
        navigate('/dashboard', { replace: true });
      }
    } catch (requestError) {
      setError(errorMessage(
        requestError,
        isRegister ? 'Registration failed.' : 'Invalid email or password.',
      ));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      {sentTo ? (
        <section className="auth-card">
          <h1>Check your inbox</h1>
          <p role="status">We sent a confirmation link to {sentTo}. It expires in 5 minutes.</p>
          <Link to="/login">Back to login</Link>
        </section>
      ) : (
        <form className="auth-card" onSubmit={submit} noValidate>
          <h1>{isRegister ? 'Create account' : 'Welcome back'}</h1>
          {isRegister && (
            <label>
              Name
              <input
                type="text"
                autoComplete="name"
                value={name}
                onBlur={() => setTouched((value) => ({ ...value, name: true }))}
                onChange={(event) => setName(event.target.value)}
              />
              {touched.name && errors.name && <span className="error" role="alert">{errors.name}</span>}
            </label>
          )}
          <label>
            Email
            <input
              type="email"
              autoComplete="email"
              value={email}
              onBlur={() => setTouched((value) => ({ ...value, email: true }))}
              onChange={(event) => setEmail(event.target.value)}
            />
            {touched.email && errors.email && <span className="error" role="alert">{errors.email}</span>}
          </label>
          <label>
            Password
            <input
              type="password"
              autoComplete={isRegister ? 'new-password' : 'current-password'}
              value={password}
              onBlur={() => setTouched((value) => ({ ...value, password: true }))}
              onChange={(event) => setPassword(event.target.value)}
            />
            {touched.password && errors.password && <span className="error" role="alert">{errors.password}</span>}
          </label>
          {isRegister && (
            <label>
              Confirm password
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onBlur={() => setTouched((value) => ({ ...value, confirmPassword: true }))}
                onChange={(event) => setConfirmPassword(event.target.value)}
              />
              {touched.confirmPassword && errors.confirmPassword && (
                <span className="error" role="alert">{errors.confirmPassword}</span>
              )}
            </label>
          )}
          {error && <span className="error form-error" role="alert">{error}</span>}
          <button className="btn" type="submit" disabled={busy}>
            {busy ? 'Please wait...' : isRegister ? 'Register' : 'Log in'}
          </button>
          {isRegister
            ? <p>Already have an account? <Link to="/login">Log in</Link></p>
            : <p>No account? <Link to="/register">Register</Link></p>}
        </form>
      )}
    </main>
  );
}

export { AuthPage };