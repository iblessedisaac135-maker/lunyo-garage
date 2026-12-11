import { useEffect, useState } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { PageLink, PageRoute, useNavigation } from '../context/NavigationContext';

const NAV_LINKS: Array<{ label: string; to: PageRoute }> = [
  { label: 'Home', to: '/' },
  { label: 'About', to: '/about' },
  { label: 'Services', to: '/services' },
  { label: 'Gallery', to: '/gallery' },
  { label: 'Contact', to: '/contact' },
];

export function Navbar() {
  const { currentRoute } = useNavigation();
  const { isAuthenticated, isWorkshopStaff, signOut } = useAuth();
  const accountDestination: PageRoute = isWorkshopStaff ? '/workshop' : '/dashboard';
  const accountDesktopLabel = isWorkshopStaff ? 'Workshop Portal' : 'My Account';
  const accountMobileLabel = isWorkshopStaff ? 'Workshop Portal' : 'My Customer Dashboard';
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setScrolled(window.scrollY > 36);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
  }, [currentRoute]);

  const handleLinkClick = () => {
    setMobileOpen(false);
  };

  return (
    <header
      className={`fixed top-0 left-0 right-0 z-50 transition-colors duration-200 ${
        scrolled
          ? 'border-b border-[#D4AF37]/25 bg-[#09090B]/95 backdrop-blur-md'
          : 'border-b border-white/10 bg-[#09090B]/80 backdrop-blur-sm'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <PageLink
          to="/"
          className="font-display text-base font-bold tracking-wide text-[#F5F3EE] whitespace-nowrap shrink-0 sm:text-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37]"
        >
          ENTEBBE <span className="text-[#D4AF37]">CENTRAL GARAGE</span>
        </PageLink>

        {/* Zone 2: 5 concise single-line text nav links */}
        <nav className="hidden items-center gap-7 md:flex" aria-label="Primary Navigation">
          {NAV_LINKS.map((link) => {
            const isActive = currentRoute === link.to;
            return (
              <PageLink
                key={link.to}
                to={link.to}
                aria-current={isActive ? 'page' : undefined}
                className={`relative py-1 text-sm font-medium whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37] ${
                  isActive ? 'text-[#D4AF37]' : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
                }`}
              >
                {link.label}
                <span
                  aria-hidden="true"
                  className={`absolute right-0 bottom-0 left-0 h-0.5 bg-[#D4AF37] transition-transform duration-200 origin-left ${
                    isActive ? 'scale-x-100' : 'scale-x-0'
                  }`}
                />
              </PageLink>
            );
          })}
        </nav>

        {/* Zone 3: Auth Actions */}
        <div className="flex items-center gap-3 shrink-0">
          {isAuthenticated ? (
            <>
              <PageLink
                to={accountDestination}
                aria-current={currentRoute === accountDestination ? 'page' : undefined}
                className="hidden rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold tracking-wide text-[#09090B] whitespace-nowrap shrink-0 transition-colors duration-200 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:inline-flex"
              >
                {accountDesktopLabel}
              </PageLink>
              <button
                type="button"
                onClick={() => void signOut()}
                className="hidden items-center gap-1.5 rounded-md border border-[#D4AF37]/40 px-3.5 py-2 text-xs font-semibold tracking-wide text-[#F5F3EE] whitespace-nowrap shrink-0 transition-colors duration-200 hover:border-[#D4AF37] hover:text-[#D4AF37] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:inline-flex cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 text-[#D4AF37]" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <PageLink
                to="/login"
                aria-current={currentRoute === '/login' ? 'page' : undefined}
                className={`hidden px-2 py-2 text-xs font-semibold tracking-wide whitespace-nowrap shrink-0 transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#D4AF37] sm:inline-flex ${
                  currentRoute === '/login'
                    ? 'text-[#D4AF37]'
                    : 'text-[#D6D3CD] hover:text-[#F5F3EE]'
                }`}
              >
                Sign In
              </PageLink>
              <PageLink
                to="/register"
                aria-current={currentRoute === '/register' ? 'page' : undefined}
                className="hidden rounded-md bg-[#D4AF37] px-4 py-2 text-xs font-semibold tracking-wide text-[#09090B] whitespace-nowrap shrink-0 transition-colors duration-200 hover:bg-[#E5C158] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D4AF37] sm:inline-flex"
              >
                Customer Sign-Up
              </PageLink>
            </>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-[#D4AF37]/30 text-[#D4AF37] transition-colors hover:bg-[#D4AF37]/10 focus-visible:outline-2 focus-visible:outline-[#D4AF37] md:hidden"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="border-t border-[#D4AF37]/20 bg-[#0D0D10] px-4 py-5 md:hidden">
          <nav className="flex flex-col gap-2" aria-label="Mobile Navigation">
            {NAV_LINKS.map((link) => {
              const isActive = currentRoute === link.to;
              return (
                <PageLink
                  key={link.to}
                  to={link.to}
                  onClick={handleLinkClick}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex min-h-[44px] items-center justify-between rounded-md px-3 text-base font-medium transition-colors ${
                    isActive
                      ? 'bg-[#D4AF37]/15 text-[#D4AF37]'
                      : 'text-[#E7E5E0] hover:bg-white/5'
                  }`}
                >
                  <span>{link.label}</span>
                  {isActive && (
                    <span className="text-xs font-semibold tracking-wide text-[#D4AF37]">
                      Active
                    </span>
                  )}
                </PageLink>
              );
            })}
            {isAuthenticated ? (
              <>
                <PageLink
                  to={accountDestination}
                  onClick={handleLinkClick}
                  className="mt-2 flex min-h-[44px] items-center justify-center rounded-md bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158]"
                >
                  {accountMobileLabel}
                </PageLink>
                <button
                  type="button"
                  onClick={() => {
                    handleLinkClick();
                    void signOut();
                  }}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-md border border-[#D4AF37]/40 px-4 py-2.5 text-sm font-semibold text-[#F5F3EE] transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37] cursor-pointer"
                >
                  <LogOut className="h-4 w-4 text-[#D4AF37]" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </>
            ) : (
              <>
                <PageLink
                  to="/login"
                  onClick={handleLinkClick}
                  className="mt-2 flex min-h-[44px] items-center justify-center rounded-md border border-[#D4AF37]/40 px-4 py-2.5 text-sm font-semibold text-[#F5F3EE] transition-colors hover:border-[#D4AF37] hover:text-[#D4AF37]"
                >
                  Customer Sign In
                </PageLink>
                <PageLink
                  to="/register"
                  onClick={handleLinkClick}
                  className="flex min-h-[44px] items-center justify-center rounded-md bg-[#D4AF37] px-4 py-2.5 text-sm font-semibold text-[#09090B] transition-colors hover:bg-[#E5C158]"
                >
                  Customer Sign-Up
                </PageLink>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
