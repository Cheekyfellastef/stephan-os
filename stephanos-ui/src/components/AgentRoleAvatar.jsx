import { AVATAR_ROLES, avatarRole } from './agentAvatarPreferences.mjs';

// Decorative native vector glyphs. Motion is appearance, never evidence of work.
const glyphs = {
  orchestrator: <><path d="M32 12 47 32 32 52 17 32Z"/><path d="M32 20v24M20 32h24"/><circle cx="32" cy="32" r="5"/></>,
  builder: <><path d="m15 23 17-10 17 10v19L32 52 15 42ZM15 23l17 10 17-10M32 33v19"/><path d="m23 19 17 10M24 43l-5-3"/></>,
  reviewer: <><path d="M32 12 49 20v13c0 10-8 16-17 20-9-4-17-10-17-20V20Z"/><path d="m22 32 7 7 13-15"/></>,
  research: <><circle cx="29" cy="28" r="12"/><path d="m38 37 11 11M29 17v22M18 28h22"/><path d="M13 48h18"/></>,
  memory: <><path d="M17 18h30v9H17zM17 29h30v9H17zM17 40h30v9H17z"/><path d="M23 22h5m-5 11h5m-5 11h5m11-22h3m-3 11h3m-3 11h3"/></>,
  ideas: <><path d="M32 11 37 24 51 27 40 36 42 51 32 44 22 51 24 36 13 27 27 24Z"/><circle cx="32" cy="32" r="4"/></>,
  specialist: <><path d="m32 13 17 9v20l-17 9-17-9V22Z"/><path d="M20 26h24M20 38h24M26 20v24m12-24v24"/><circle cx="32" cy="32" r="5"/></>,
  architect: <><path d="M13 45h38M18 42V19l14-8 14 8v23M24 41V28h16v13M18 23h28"/><path d="m24 17 8 5 8-5"/></>,
  'runtime-observer': <><path d="M12 31 22 20h20l10 11-10 11H22Z"/><circle cx="32" cy="31" r="7"/><path d="M32 15v5m0 22v6"/></>,
  integrator: <><path d="M14 20h13v25H14zM37 20h13v25H37zM27 26h10m-10 13h10"/><path d="m29 31 6 5m0-5-6 5"/></>,
  'transport-operator': <><path d="M14 20h10v10H14zM40 34h10v10H40zM24 25h13l-5-5m5 5-5 5M40 39H27l5-5m-5 5 5 5"/></>,
  'ui-operator': <><path d="M13 16h38v31H13zM13 23h38M20 30h11v10H20zM36 30h9m-9 5h9m-9 5h9"/><path d="M17 20h3m4 0h3"/></>,
  execution: <><path d="M16 20h10v28H16zM38 20h10v28H38zM26 27h12v14H26zM11 15h20m2 0h20"/><path d="m30 31 3 5 4-7"/></>,
  generic: <><circle cx="32" cy="25" r="9"/><path d="M15 48c3-15 31-15 34 0M21 48h22"/></>,
};
// Stylised avatar silhouettes, not just a status icon. The chest emblem encodes the design role.
const hulls = {
  orchestrator: ['M20 18 32 9 44 18 42 34 32 39 22 34Z','M19 16 32 12 45 16 47 28 41 38H23L17 28Z'],
  builder: ['M18 13h28v23H18Z','M15 19 21 12H43L49 19 44 36H20Z'],
  reviewer: ['M18 15 32 10 46 15v15L32 40 18 30Z','M21 13H43L49 26 42 37 32 41 22 37 15 26Z'],
  research: ['M21 13Q32 5 43 13L47 25 40 36H24L17 25Z','M15 21 24 11H40L49 21 43 35H21Z'],
  memory: ['M18 13H46V18H49V33H42V39H22V33H15V18H18Z','M20 12 44 12 47 29 38 38H26L17 29Z'],
  ideas: ['M32 7 44 17 47 30 39 39H25L17 30 20 17Z','M17 19 32 10 47 19 44 32 32 40 20 32Z'],
  specialist: ['M21 12H43L49 24 43 36H21L15 24Z','M20 17 32 9 44 17 48 30 41 38H23L16 30Z'],
  architect: ['M16 19 24 11H40L48 19 44 34 32 40 20 34Z','M18 19h7V13h4V8h6v5h4v6h7l-3 18H21Z'],
  'runtime-observer': ['M20 13h24v7h5v10l-9 9H24l-9-9V20h5Z','M18 20Q18 9 32 9T46 20l5 8-8 11H21l-8-11Z'],
  integrator: ['M16 13h13v4h6v-4h13v18l-9 9H25l-9-9Z','M14 22h5v-7h7V10h12v5h7v7h5l-5 15H19Z'],
  'transport-operator': ['M16 18h5V9h4v9h14V9h4v9h5l-5 20H21Z','M16 18 25 11 32 16 39 11 48 18 44 34 32 40 20 34Z'],
  'ui-operator': ['M15 15h34v22H15Z','M15 19 24 11h19v7h6v18H21l-6-7Z'],
  execution: ['M18 15h28v20l-5 4H23l-5-4ZM15 37h34v4H15Z','M14 19 26 12h12l12 7-7 17-11 5-11-5Z'],
  generic: ['M20 18Q32 8 44 18V30Q32 43 20 30Z','M19 18Q32 10 45 18L47 28 39 37H25L17 28Z'],
};
export default function AgentRoleAvatar({ agent, design, animated = false }) {
  const role = avatarRole(agent);
  const option = AVATAR_ROLES[role].choices.find(item => item.id === design?.id) || AVATAR_ROLES[role].choices[0];
  const variant = AVATAR_ROLES[role].choices.indexOf(option);
  return <span className={`agent-role-avatar ${animated ? 'agent-role-avatar--motion' : ''}`}
    data-avatar-role={role} data-avatar-design={option.id} aria-hidden="true"
    style={{ '--agent-avatar-color': option.color }}>
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
      <circle cx="32" cy="32" r="28" strokeOpacity=".22" />
      <g className="agent-role-avatar__orbit" strokeOpacity=".75">
        {variant === 0 ? <path d="M32 4a28 28 0 0 1 28 28M32 60A28 28 0 0 1 4 32"/> : <><path d="M32 4 60 32 32 60 4 32Z" strokeDasharray="6 4"/><circle cx="32" cy="4" r="2" fill="currentColor"/></>}
      </g>
      <g className="agent-role-avatar__portrait">
        <path d={role === 'execution' && variant === 1 ? 'M7 39 23 36H41L57 39 49 52H15Z' : variant === 0 ? 'M18 42 26 37H38L46 42 51 52H13Z' : 'M16 43 24 36H40L48 43 54 52H10Z'} fill="currentColor" fillOpacity=".13"/>
        <path d={hulls[role][variant]} fill="currentColor" fillOpacity=".16"/>
        <path d={variant === 0 ? 'M23 23h18v6H23z' : 'm22 25 10-3 10 3-3 5H25Z'} fill="currentColor" fillOpacity=".7" strokeWidth="1"/>
        <path d="M27 34h10M18 47h5m18 0h5" strokeOpacity=".6" strokeWidth="1"/>
        <g transform="translate(24 39) scale(.25)" strokeWidth="5">{glyphs[role]}</g>
      </g>
    </svg>
  </span>;
}
