import { useState, useEffect } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import Sidebar from './Sidebar';
import Navbar from './Navbar';
import AmbientBackground from './AmbientBackground';
import { useTheme } from '../../hooks/useTheme.jsx';
import { useAuthStore } from '../../store/authStore';
import { usePushNotifications } from '../../hooks/usePushNotifications';
import MitraChatWidget from '../mitra/MitraChatWidget';
import PushPermissionBanner from '../notifications/PushPermissionBanner';

const Layout = () => {
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const { isDarkMode } = useTheme();
  const { user } = useAuthStore();
  const location = useLocation();
  const pushNotifications = usePushNotifications(user);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [location.pathname]);

  return (
    <div className="relative min-h-screen bg-background text-foreground transition-colors duration-300">
      <AmbientBackground variant="app" />

      {isDarkMode && <div className="dark-ambient" aria-hidden="true" />}

      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/45 backdrop-blur-sm lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      <Sidebar
        isOpen={sidebarOpen}
        mobileOpen={mobileSidebarOpen}
        onMobileClose={() => setMobileSidebarOpen(false)}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
      />

      <div
        className={`relative z-10 min-h-screen transition-all duration-300 ease-out ${
          sidebarOpen ? 'lg:ml-[17.5rem]' : 'lg:ml-[5.75rem]'
        }`}
      >
        <Navbar
          onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
          onMobileMenuClick={() => setMobileSidebarOpen(true)}
          sidebarOpen={sidebarOpen}
        />

        <PushPermissionBanner pushNotifications={pushNotifications} />

        <main className="px-4 pb-10 pt-5 sm:px-6 lg:px-8 lg:pt-7">
          <div key={location.pathname} className="page-enter mx-auto max-w-[1480px]">
            <Outlet />
          </div>
        </main>
      </div>

      <MitraChatWidget />
    </div>
  );
};

export default Layout;
