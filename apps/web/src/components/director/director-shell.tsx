'use client';

import { useState, type ReactNode } from 'react';
import type { Actor } from '@aurex/contracts';
import { DirectorSidebar } from './director-sidebar';
import { DirectorHeader } from './director-header';

export function DirectorShell({ actor, children }: { actor: Actor; children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className={`dir-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <DirectorSidebar
        actor={actor}
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="dir-main-wrap">
        <DirectorHeader actor={actor} onOpenMobileMenu={() => setMobileOpen(true)} />
        <main className="dir-main-content">{children}</main>
        <footer className="main-footer">
          AUREX Director Dashboard <span>Verified real-time data · Organization isolated</span>
        </footer>
      </div>
    </div>
  );
}
