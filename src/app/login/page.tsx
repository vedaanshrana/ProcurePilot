'use client';

import React, { useState } from 'react';
import { ArrowRight, Layers, ShieldCheck } from 'lucide-react';

export default function LoginPage() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDemoLogin = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'demo@procurepilot.dev',
          password: 'DemoEvaluation2026!',
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error || 'Demo workspace is not seeded yet. Run `npx prisma db seed` first.');
        setLoading(false);
        return;
      }

      // Perform clean full navigation to guarantee browser session cookie is committed
      window.location.href = '/';
    } catch {
      setError('Network error. Unable to connect to the server.');
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: 'var(--bg)',
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
      }}
    >
      <div
        className="panel"
        style={{
          width: '100%',
          maxWidth: '420px',
          padding: '28px 24px',
          boxShadow: '0 8px 30px rgba(23, 32, 45, 0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '11px', marginBottom: '20px' }}>
          <div
            className="brand-mark-logo"
            style={{
              width: '34px',
              height: '34px',
              background: '#1e293b',
              color: '#ffffff',
              borderRadius: '8px',
            }}
          >
            <Layers size={18} />
          </div>
          <div>
            <div className="brand-name">
              ProcurePilot<span>.</span>
            </div>
            <div className="brand-sub">CONSTRUCTION PROCUREMENT</div>
          </div>
        </div>

        <h1 style={{ fontSize: '18px', fontWeight: 650, margin: '0 0 6px', letterSpacing: '-0.3px' }}>
          Open-Source Demo Access
        </h1>
        <p style={{ color: 'var(--muted)', fontSize: '12px', margin: '0 0 20px', lineHeight: 1.45 }}>
          Explore construction material procurement, BIS-standardized catalogue matching, supplier RFQs, and PO approvals in a pre-seeded demo workspace.
        </p>

        {error && (
          <div
            className="alert"
            style={{
              background: '#fbf0f0',
              borderColor: '#f5c6cb',
              color: '#842029',
              marginBottom: '16px',
            }}
          >
            {error}
          </div>
        )}

        <div
          style={{
            padding: '14px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '8px',
            fontSize: '12px',
            marginBottom: '16px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600, color: '#0f172a', marginBottom: '6px' }}>
            <ShieldCheck size={14} /> Pre-configured Demo Workspace
          </div>
          <div style={{ color: '#475569', lineHeight: 1.5 }}>
            Workspace: <strong>Concrete &amp; Co.</strong> (Delhi NCR)
            <br />
            Role: <strong>Workspace Owner</strong>
          </div>
        </div>

        <button
          type="button"
          className="btn btn-primary"
          disabled={loading}
          onClick={handleDemoLogin}
          style={{
            width: '100%',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '6px',
            padding: '10px 16px',
          }}
        >
          {loading ? 'Entering Demo Workspace...' : (
            <>
              Enter Demo Workspace <ArrowRight size={14} />
            </>
          )}
        </button>

        <div className="divider" style={{ margin: '20px 0 16px' }} />

        <div style={{ fontSize: '11px', color: 'var(--muted)', textAlign: 'center' }}>
          Want to test multi-tenant isolation?{' '}
          <a
            href="/register"
            style={{ color: 'var(--blue)', fontWeight: 600, textDecoration: 'none' }}
          >
            Provision a fresh workspace
          </a>
        </div>
      </div>
    </div>
  );
}
