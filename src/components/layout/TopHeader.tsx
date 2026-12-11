import React, { useState, useRef, useEffect } from 'react';
import { Search, Printer, Calendar, Sun, Moon, Menu, FileText, ChevronDown, Building2, TrendingUp } from 'lucide-react';
import { useFilters } from '../../context/FilterContext';
import { visibleNavGroups } from './Sidebar';
import { useAuth } from '../../context/AuthContext';
import { HUB_DATA } from '../../data';

export interface DriveReportItem {
  id: string;
  title: string;
  url: string;
  icon: React.ReactNode;
}

// Cấu hình đường dẫn Google Drive (thay link Google Drive của bạn trực tiếp tại đây)
export const DRIVE_REPORT_LINKS: DriveReportItem[] = [
  {
    id: 'internal-report',
    title: 'Báo Cáo Nội Bộ',
    url: 'https://drive.google.com/drive/folders/1sYFd1UvT3ZT21NE0-wWxTvK5CcJZ8Ygr?usp=sharing', // << Dán link Google Drive Báo Cáo Nội Bộ vào đây
    icon: <Building2 className="h-4 w-4 text-brand-gold" />,
  },
  {
    id: 'industry-report',
    title: 'Báo Cáo Ngành F&B',
    url: 'https://drive.google.com/drive/folders/1ADLPRkh-sG6Mn0kSLIMtG2XNRC3yVzkw?usp=sharing', // << Dán link Google Drive Báo Cáo Ngành F&B vào đây
    icon: <TrendingUp className="h-4 w-4 text-brand-amber" />,
  },
];

export const TopHeader: React.FC = () => {
  const { activeView, setIsCommandPaletteOpen, theme, toggleTheme, toggleSidebar } = useFilters();
  const { canMkt, canView } = useAuth();
  const [isReportOpen, setIsReportOpen] = useState(false);
  const reportDropdownRef = useRef<HTMLDivElement>(null);

  // Close dropdown on click outside or Escape key
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (reportDropdownRef.current && !reportDropdownRef.current.contains(event.target as Node)) {
        setIsReportOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsReportOpen(false);
      }
    };

    if (isReportOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleKeyDown);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isReportOpen]);

  // Find active item info
  let currentGroup = '';
  let currentItem: any = null;

  for (const group of visibleNavGroups(canMkt, canView)) {
    const found = group.items.find(it => it.id === activeView);
    if (found) {
      currentGroup = group.groupTitle;
      currentItem = found;
      break;
    }
  }
  // A1 · hai màn không nằm trong menu.
  if (!currentItem && activeView === 'a1') {
    currentGroup = 'QUẢN TRỊ';
    currentItem = { code: 'A1', title: 'Quản lý quyền xem' };
  } else if (!currentItem && activeView === 'login') {
    currentGroup = 'TÀI KHOẢN';
    currentItem = { code: '', title: 'Đăng nhập' };
  }

  const handlePrint = () => {
    window.print();
  };

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-2 border-b border-brand-border bg-brand-surface/90 px-3 sm:px-6 backdrop-blur-md">
      {/* Hamburger — chỉ hiện dưới breakpoint lg, mở drawer sidebar */}
      <button
        onClick={toggleSidebar}
        className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg text-brand-muted hover:bg-brand-cardHover hover:text-brand-text lg:hidden"
        aria-label="Mở menu điều hướng"
      >
        <Menu className="h-4.5 w-4.5" />
      </button>

      {/* Breadcrumbs */}
      <div className="flex min-w-0 flex-1 items-center gap-2 text-xs">
        <span className="hidden text-brand-muted font-medium sm:inline flex-shrink-0">
          {currentGroup.split('·')[0].trim()}
        </span>
        <span className="hidden text-brand-faint sm:inline flex-shrink-0">/</span>
        <span className="font-bold text-brand-text flex items-center gap-1.5 min-w-0">
          <span className="font-mono text-brand-gold flex-shrink-0">{currentItem?.code}</span>
          <span className="truncate">{currentItem?.title}</span>
        </span>
      </div>

      {/* Right actions */}
      <div className="flex flex-shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Quick Search */}
        <button
          onClick={() => setIsCommandPaletteOpen(true)}
          className="flex h-8 items-center gap-2 rounded-lg border border-brand-border bg-brand-dark/40 px-2 sm:px-3 text-xs text-brand-muted hover:border-brand-gold hover:text-brand-text transition-colors"
          title="Tìm kiếm nhanh (⌘K)"
          aria-label="Tìm kiếm nhanh"
        >
          <Search className="h-3.5 w-3.5 flex-shrink-0" />
          <span className="hidden sm:inline">Tìm kiếm</span>
          <kbd className="hidden md:inline-block rounded bg-brand-surface px-1.5 py-0.5 text-[9px] font-mono text-brand-faint border border-brand-border">
            ⌘K
          </kbd>
        </button>

        {/* Menu Báo Cáo (Google Drive) */}
        <div className="relative" ref={reportDropdownRef}>
          <button
            type="button"
            onClick={() => setIsReportOpen(prev => !prev)}
            aria-expanded={isReportOpen}
            aria-haspopup="true"
            className={`flex h-8 items-center gap-1.5 rounded-lg border px-2 sm:px-3 text-xs font-semibold transition-all duration-150 ${isReportOpen
                ? 'border-brand-gold bg-brand-dark/70 text-brand-gold shadow-glow-sm'
                : 'border-brand-border bg-brand-dark/40 text-brand-muted hover:border-brand-gold hover:text-brand-gold'
              }`}
            title="Menu Báo Cáo (Google Drive)"
          >
            <FileText className="h-3.5 w-3.5 flex-shrink-0" />
            <span className="hidden sm:inline">Báo Cáo</span>
            <ChevronDown
              className={`h-3 w-3 text-brand-muted transition-transform duration-200 ${isReportOpen ? 'rotate-180 text-brand-gold' : ''
                }`}
            />
          </button>

          {/* Submenu Dropdown */}
          {isReportOpen && (
            <div
              style={{ backgroundColor: 'var(--bg-surface)' }}
              className="absolute right-0 top-full mt-2 w-48 sm:w-52 rounded-xl border border-brand-border bg-brand-surface p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-150"
            >
              <div className="space-y-1">
                {DRIVE_REPORT_LINKS.map((item) => (
                  <a
                    key={item.id}
                    href={item.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setIsReportOpen(false)}
                    className="group flex items-center gap-2.5 rounded-lg px-2.5 py-2 transition-all hover:bg-brand-cardHover border border-transparent hover:border-brand-gold/30"
                  >
                    <div className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg border border-brand-border bg-brand-dark/60 text-brand-gold group-hover:border-brand-gold group-hover:bg-brand-surface transition-colors">
                      {item.icon}
                    </div>
                    <span className="text-xs font-semibold text-brand-text group-hover:text-brand-gold transition-colors truncate">
                      {item.title}
                    </span>
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Print / Report — ẩn trên mobile để ưu tiên diện tích tiêu đề */}
        <button
          onClick={handlePrint}
          className="hidden sm:flex h-8 items-center gap-1.5 rounded-lg border border-brand-border bg-brand-dark/40 px-3 text-xs font-semibold text-brand-muted hover:border-brand-gold hover:text-brand-gold transition-colors"
          title="In báo cáo / Lưu PDF"
        >
          <Printer className="h-3.5 w-3.5" />
          <span>In Báo Cáo</span>
        </button>

        {/* Update date timestamp */}
        <div className="hidden md:flex items-center gap-1 text-[11px] font-mono text-brand-muted border-l border-brand-border pl-2.5 pr-1">
          <Calendar className="h-3.5 w-3.5 text-brand-faint" />
          <span>Cập nhật: {HUB_DATA.meta.built || '25/08/2026'}</span>
        </div>

        {/* Theme Toggle Button - Placed at the furthest right corner (Góc phải trong cùng) */}
        <button
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Chuyển sang Giao diện Sáng (Light Mode)' : 'Chuyển sang Giao diện Tối (Dark Mode)'}
          title={theme === 'dark' ? 'Chuyển sang Giao diện Sáng (Light Mode)' : 'Chuyển sang Giao diện Tối (Dark Mode)'}
          className="group relative flex h-8 w-8 items-center justify-center rounded-lg border border-brand-border bg-brand-dark/50 text-brand-muted hover:border-brand-gold hover:bg-brand-surface hover:text-brand-gold hover:shadow-glow-sm transition-all duration-200"
        >
          <span className="sr-only">
            {theme === 'dark' ? 'Giao diện Sáng' : 'Giao diện Tối'}
          </span>
          {theme === 'dark' ? (
            <Sun className="h-4 w-4 text-brand-goldLight transition-transform duration-300 group-hover:rotate-45" />
          ) : (
            <Moon className="h-4 w-4 text-brand-gold transition-transform duration-300 group-hover:-rotate-12" />
          )}
        </button>
      </div>
    </header>
  );
};
