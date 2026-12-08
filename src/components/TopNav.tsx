import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, FolderKanban } from 'lucide-react';
import type { IntegrationProject } from '../types/integration';

export type WorkbenchSection =
  | 'ingest'
  | 'workspace'
  | 'export'
  | 'overview'
  | 'risks';

interface TopNavProps {
  projects: IntegrationProject[];
  activeProjectId: string;
  onSelectProject: (projectId: string) => void;
  activeSection: WorkbenchSection;
  onSelectSection: (section: WorkbenchSection) => void;
}

const NAV_ITEMS: { id: WorkbenchSection; label: string }[] = [
  { id: 'ingest', label: '1. Ingest Knowledge' },
  { id: 'workspace', label: '2. Mapping Workspace' },
  { id: 'export', label: '3. Export & Handoff' },
  { id: 'overview', label: 'Overview' },
  { id: 'risks', label: 'Risks' },
];

export function TopNav({
  projects,
  activeProjectId,
  onSelectProject,
  activeSection,
  onSelectSection,
}: TopNavProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  const activeProject =
    projects.find((project) => project.id === activeProjectId) ?? projects[0];

  useEffect(() => {
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
      }
    };

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-8 px-6">
        <button
          type="button"
          onClick={() => onSelectSection('overview')}
          className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600"
        >
          SchemaBridge
        </button>

        <nav
          aria-label="Workbench sections"
          className="hidden md:flex items-center gap-7"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectSection(item.id)}
                className={`relative py-5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 ${
                  isActive
                    ? 'text-slate-900'
                    : 'text-slate-500 hover:text-slate-900'
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 bg-blue-600"
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div ref={dropdownRef} className="relative shrink-0">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((prev) => !prev)}
            className="flex h-10 items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3.5 text-sm font-medium text-slate-800 transition-colors duration-150 hover:border-slate-300 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0"
          >
            <FolderKanban className="h-4 w-4 text-slate-500 shrink-0" />
            <span className="max-w-[240px] truncate">{activeProject.name}</span>
            <ChevronDown
              className={`h-4 w-4 text-slate-500 shrink-0 transition-transform duration-150 ${
                menuOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {menuOpen && (
            <div
              role="listbox"
              aria-label="Select integration project"
              className="absolute right-0 mt-2 w-80 rounded-lg border border-slate-200 bg-white py-1.5 shadow-lg"
            >
              <div className="px-3.5 py-2 text-xs font-medium text-slate-500 border-b border-slate-100">
                Integration Projects
              </div>
              {projects.map((project) => {
                const selected = project.id === activeProject.id;
                return (
                  <button
                    key={project.id}
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onSelectProject(project.id);
                      setMenuOpen(false);
                    }}
                    className={`flex w-full items-start justify-between gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 ${
                      selected
                        ? 'bg-slate-50 text-slate-900'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900">
                        {project.name}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-slate-500">
                        {project.sourceSystemName} · {project.targetSystemName}
                      </div>
                    </div>
                    {selected && (
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center gap-4 overflow-x-auto border-t border-slate-100 px-6 py-2 md:hidden">
        {NAV_ITEMS.map((item) => {
          const isActive = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 ${
                isActive ? 'text-blue-600' : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </header>
  );
}
