import { LoginForm } from '@/components/login-form';
import { webConfigurationIssues } from '@/lib/deployment-status';
export const dynamic = 'force-dynamic';
export default function Login() {
  const configured = webConfigurationIssues(process.env).length === 0;
  return (
    <div className="login-layout">
      <section className="login-story">
        <div className="wordmark light">
          <span className="brand-icon">A</span>AUREX
        </div>
        <div>
          <div className="eyebrow">CLARITY ACROSS YOUR BUSINESS</div>
          <h1>
            Every operation.
            <br />
            One connected
            <br />
            <em>workspace.</em>
          </h1>
          <p>
            Bring your people, partners and products together. Build better decisions on a shared
            foundation.
          </p>
        </div>
        <div className="login-caption">
          <span className="tiny-line" />
          DIRECTOR DASHBOARD & MANAGEMENT SYSTEM
        </div>
      </section>
      <section className="login-panel">
        <div className="login-card">
          <div className="eyebrow">WELCOME TO AUREX</div>
          <h2>Your workspace awaits.</h2>
          <p className="muted">Sign in with your organization account to continue.</p>
          {configured ? (
            <LoginForm mode={process.env.AUTH_MODE ?? 'local'} />
          ) : (
            <p className="error" role="status">
              Sign-in is being configured. Please contact your administrator.
            </p>
          )}
          <div className="login-note">Access is limited to authorized team members.</div>
        </div>
      </section>
    </div>
  );
}
