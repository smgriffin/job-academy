import { useUIStore } from '../../store/ui-store';
import { SkillPanel } from './panels/SkillPanel';
import { CredentialPanel } from './panels/CredentialPanel';
import { JobTitlePanel } from './panels/JobTitlePanel';
import { IndustryPanel } from './panels/IndustryPanel';
import { JDPanel } from './panels/JDPanel';

export function SidePanel() {
  const { selectedNode, sidePanelOpen, setSidePanelOpen } = useUIStore();

  if (!sidePanelOpen || !selectedNode) return null;

  const onClose = () => setSidePanelOpen(false);

  return (
    <div className="absolute top-0 right-0 h-full w-80 bg-zinc-900 border-l border-zinc-700 shadow-2xl z-20 flex flex-col overflow-hidden">
      <div className="flex items-center justify-between p-4 border-b border-zinc-700">
        <h2 className="text-sm font-semibold text-zinc-300 uppercase tracking-wider">
          {selectedNode.type}
        </h2>
        <button
          onClick={onClose}
          className="text-zinc-500 hover:text-zinc-200 text-xl cursor-pointer"
          aria-label="Close panel"
        >
          ×
        </button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {selectedNode.type === 'skill' && <SkillPanel skillId={selectedNode.id} onClose={onClose} />}
        {selectedNode.type === 'credential' && (
          <CredentialPanel credentialId={selectedNode.id} onClose={onClose} />
        )}
        {selectedNode.type === 'jobTitle' && (
          <JobTitlePanel jobTitleId={selectedNode.id} onClose={onClose} />
        )}
        {selectedNode.type === 'industry' && (
          <IndustryPanel industryId={selectedNode.id} onClose={onClose} />
        )}
        {selectedNode.type === 'jd' && <JDPanel jdId={selectedNode.id} onClose={onClose} />}
      </div>
    </div>
  );
}
