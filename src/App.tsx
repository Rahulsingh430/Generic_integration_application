/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { ExportHandoffView } from './components/ExportHandoffView';
import { KnowledgeIngestionHub } from './components/KnowledgeIngestionHub';
import { MappingWorkspace } from './components/MappingWorkspace';
import { ProjectWorkspace } from './components/ProjectWorkspace';
import { TopNav, type WorkbenchSection } from './components/TopNav';
import { ENTERPRISE_PRESETS } from './data/presets';
import type { IntegrationProject } from './types/integration';
import { schemaFieldsToSampleJson } from './utils/schemaParser';

interface RawSpecDrafts {
  sourceSpecText: string;
  targetSpecText: string;
}

function createInitialProjects(): IntegrationProject[] {
  return structuredClone(ENTERPRISE_PRESETS);
}

function createInitialSpecDrafts(
  projects: IntegrationProject[]
): Record<string, RawSpecDrafts> {
  const drafts: Record<string, RawSpecDrafts> = {};
  for (const project of projects) {
    drafts[project.id] = {
      sourceSpecText: schemaFieldsToSampleJson(project.sourceSchema),
      targetSpecText: schemaFieldsToSampleJson(project.targetSchema),
    };
  }
  return drafts;
}

export default function App() {
  const [projects, setProjects] = useState<IntegrationProject[]>(
    createInitialProjects
  );
  const [specDrafts, setSpecDrafts] = useState<Record<string, RawSpecDrafts>>(
    () => createInitialSpecDrafts(ENTERPRISE_PRESETS)
  );
  const [activeProjectId, setActiveProjectId] = useState<string>(
    ENTERPRISE_PRESETS[0].id
  );
  const [activeSection, setActiveSection] =
    useState<WorkbenchSection>('workspace');

  const activeProject =
    projects.find((project) => project.id === activeProjectId) ?? projects[0];

  const activeDrafts = specDrafts[activeProject.id] ?? {
    sourceSpecText: '',
    targetSpecText: '',
  };

  const handleSelectProject = (projectId: string) => {
    setActiveProjectId(projectId);
  };

  const handleUpdateActiveProject = (patch: Partial<IntegrationProject>) => {
    setProjects((prev) =>
      prev.map((project) =>
        project.id === activeProject.id ? { ...project, ...patch } : project
      )
    );
  };

  const handleUpdateSpecDraft = (patch: Partial<RawSpecDrafts>) => {
    setSpecDrafts((prev) => ({
      ...prev,
      [activeProject.id]: {
        ...(prev[activeProject.id] ?? {
          sourceSpecText: '',
          targetSpecText: '',
        }),
        ...patch,
      },
    }));
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <TopNav
        projects={projects}
        activeProjectId={activeProject.id}
        onSelectProject={handleSelectProject}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
      />

      {activeSection === 'ingest' ? (
        <KnowledgeIngestionHub
          project={activeProject}
          sourceSpecText={activeDrafts.sourceSpecText}
          targetSpecText={activeDrafts.targetSpecText}
          onSourceSpecTextChange={(text) =>
            handleUpdateSpecDraft({ sourceSpecText: text })
          }
          onTargetSpecTextChange={(text) =>
            handleUpdateSpecDraft({ targetSpecText: text })
          }
          onUpdateProject={handleUpdateActiveProject}
        />
      ) : activeSection === 'workspace' ? (
        <MappingWorkspace
          project={activeProject}
          sourceSpecText={activeDrafts.sourceSpecText}
          onUpdateProject={handleUpdateActiveProject}
          onNavigateSection={setActiveSection}
        />
      ) : activeSection === 'export' ? (
        <ExportHandoffView
          project={activeProject}
          sourceSpecText={activeDrafts.sourceSpecText}
          onNavigateSection={setActiveSection}
        />
      ) : (
        <ProjectWorkspace
          project={activeProject}
          activeSection={activeSection}
          onSelectSection={setActiveSection}
          onSwitchToPreset={handleSelectProject}
        />
      )}
    </div>
  );
}
