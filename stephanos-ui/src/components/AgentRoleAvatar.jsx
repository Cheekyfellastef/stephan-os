import { AVATAR_ROLES, avatarRole } from './agentAvatarPreferences.mjs';
import './AgentRoleAvatarMotion.css';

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

// Full-body appearance-only alternatives. Existing two default portraits remain unchanged.
const silhouetteArt = {
  'runtime-observer.orb.v2': <><ellipse cx="0" cy="0" rx="55" ry="24" transform="rotate(-28)" fill="none" stroke="currentColor" strokeWidth="4"/><ellipse cx="0" cy="0" rx="55" ry="24" transform="rotate(28)" fill="none" stroke="currentColor" strokeWidth="4"/><path d="M0 -46 A46 46 0 0 1 0 46 A46 46 0 0 1 0 -46Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><ellipse rx="31" ry="20" fill="#142130" stroke="currentColor" strokeWidth="3"/><ellipse rx="13" ry="13" fill="#eff7ff" stroke="#142130" strokeWidth="2.5"/><circle fill="#364a5f" r="6"/><path d="M-29 -27L-18 -35H18L29 -27M-27 27L-18 35H18L27 27" fill="none" stroke="currentColor" strokeWidth="4"/><circle cx="-48" cy="-24" r="5" fill="#eff7ff" stroke="#142130" strokeWidth="2.5"/><circle cx="48" cy="24" r="5" fill="#eff7ff" stroke="#142130" strokeWidth="2.5"/></>,
  'builder.crawler.v2': <><path d="M-40 17L-55 32 -69 30 -73 47 -25 47 -18 20M40 17L55 32 69 30 73 47 25 47 18 20" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-45 47H-27M27 47H45M-67 40H-25M25 40H67" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-24 -16L-48 -37 -67 -15 -61 -7 -48 -20 -29 -1M24 -16L48 -37 67 -15 61 -7 48 -20 29 -1" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-20 -3L-58 5 -64 -9 -72 -5 -67 14 -24 13M20 -3L58 5 64 -9 72 -5 67 14 24 13" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-30 -23H30L38 24H-38Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-19 -43H19V-23H-19Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-12 -34H12M-17 4H17M-17 12H17" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'architect.surveyor.v2': <><path d="M0 -53L20 -22 13 -6H-13L-20 -22Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M0 -44L11 -23 0 -13 -11 -23Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-12 -5H12L23 31 13 44H-13L-23 31Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-16 1L-34 36 -28 47 -17 30M16 1L34 36 28 47 17 30" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-13 39L-18 70H-6L0 44 6 70H18L13 39Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M0 -1V38M-16 26H16M-8 12H8" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'execution.walker.v2': <><path d="M-57 -24H-24L-19 20H-60L-67 2ZM57 -24H24L19 20H60L67 2Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-28 -32L-15 -43H15L28 -32 40 28H-40Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-16 -32H16V-13H-16Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-11 -27H11V-20H-11Z" fill="#eff7ff" stroke="#142130" strokeWidth="2.5"/><path d="M-37 26H-9L-12 57H-46ZM37 26H9L12 57H46Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-29 8H29M-45 -4V11M45 -4V11M-33 43H-17M17 43H33" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'integrator.twinlink.v2': <><path d="M-62 -26L-47 -44 -24 -38 -18 -14 -31 5 -53 5Z M62 -26L47 -44 24 -38 18 -14 31 5 53 5Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-55 -23H-27V-12H-55ZM55 -23H27V-12H55Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-55 5H-30L-20 30 -34 52H-51L-65 30ZM55 5H30L20 30 34 52H51L65 30Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-24 -9H24M-24 15H24M-20 29H20" fill="none" stroke="currentColor" strokeWidth="4"/><circle r="14" cy="10" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-5 10H5M0 5V15" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'memory.monolith.v2': <><path d="M-25 -49L0 -57 25 -49V53L0 62 -25 53Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-17 -43H17V-24H-17ZM-17 -17H17V3H-17ZM-17 10H17V30H-17ZM-17 37H17V49H-17Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-10 -34H2M-10 -7H2M-10 20H2M-10 43H2" fill="none" stroke="currentColor" strokeWidth="4"/><g fill="#eff7ff" stroke="#142130" strokeWidth="2.5"><circle cx="10" cy="-34" r="2"/><circle cx="10" cy="-7" r="2"/><circle cx="10" cy="20" r="2"/></g></>,
  'ui-operator.mobilepanel.v2': <><path d="M-63 -35H63V25H-63Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><rect x="-55" y="-28" width="110" height="45" rx="5" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-46 -17H45M-46 -7H-8V8H-46ZM2 -6H44M2 2H44M2 10H27" fill="none" stroke="currentColor" strokeWidth="4"/><path d="M-10 25H10V43H-10ZM-35 43H35L43 53H-43Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><circle cx="-27" cy="55" r="7" fill="#142130" stroke="currentColor" strokeWidth="3"/><circle cx="27" cy="55" r="7" fill="#142130" stroke="currentColor" strokeWidth="3"/></>,
  'transport-operator.tripodrelay.v2': <><path d="M-11 -15L-36 -50 -42 -43 -21 -7M11 -15L36 -50 42 -43 21 -7" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><circle cx="-40" cy="-49" r="5" fill="#eff7ff" stroke="#142130" strokeWidth="2.5"/><circle cx="40" cy="-49" r="5" fill="#eff7ff" stroke="#142130" strokeWidth="2.5"/><path d="M0 -27L31 -7 0 24 -31 -7Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-17 -7L0 -17 17 -7 0 10Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-11 18L-48 43 -62 56 -47 59 -4 31M11 18L48 43 62 56 47 59 4 31M-4 24L-8 63H8L4 24Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-5 -5L0 0 5 -5" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'orchestrator.commandring.v2': <><circle r="51" fill="none" stroke="currentColor" strokeWidth="4"/><path d="M-8 -68H8V-47H-8ZM-8 47H8V68H-8ZM-68 -8H-47V8H-68ZM47 -8H68V8H47Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M0 -34L30 -17V17L0 34 -30 17V-17Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><circle r="16" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-8 0H8M0 -8V8" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'reviewer.shieldwarden.v2': <><path d="M0 -60L43 -44V-8Q40 29 0 53 -40 29 -43 -8V-44Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M0 -43L27 -33V-8Q25 12 0 34 -25 12 -27 -8V-33Z" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-15 -4L-4 8 16 -16" fill="none" stroke="currentColor" strokeWidth="4"/><path d="M-12 49H12L22 64H-22Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/></>,
  'research.telescope.v2': <><path d="M-58 3L32 -48 49 -23 -41 28Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><ellipse cx="41" cy="-36" rx="17" ry="20" transform="rotate(-28 41 -36)" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-8 3H12V18H-8ZM-5 18H5L-42 58H-54ZM5 18H14L52 58H40ZM-5 18H5V63H-5Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M-44 11L13 -22" fill="none" stroke="currentColor" strokeWidth="4"/></>,
  'ideas.starburst.v2': <><path d="M0 -64L17 -25 57 -43 39 -4 67 17 24 25 20 62 -5 36 -34 59 -29 17 -63 0 -21 -12Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><circle r="24" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M0 -15L5 -4 17 0 5 4 0 15 -5 4 -17 0 -5 -4Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/></>,
  'specialist.instrumentarm.v2': <><path d="M-57 52H42L52 64H-67Z M-41 51V16H-12V51Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><circle cx="-26" cy="14" r="18" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M-36 4L-6 -45 14 -34 -14 14Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><circle cx="4" cy="-40" r="15" fill="#142130" stroke="currentColor" strokeWidth="3"/><path d="M16 -45L52 -17 45 -2 5 -31Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/><path d="M43 -5L56 10 67 -2M43 -5L34 12" fill="none" stroke="currentColor" strokeWidth="4"/><path d="M-9 29H28V52H-9Z" fill="currentColor" fillOpacity=".78" stroke="currentColor" strokeWidth="3"/></>,
};

export default function AgentRoleAvatar({ agent, design, animated = false }) {
  const role = avatarRole(agent);
  const option = AVATAR_ROLES[role].choices.find(item => item.id === design?.id);
  if (!option) {
    return <span className="agent-role-avatar" data-avatar-role={role} data-avatar-selection="unselected" aria-hidden="true"
      style={{ '--agent-avatar-color': '#8da8c3' }}>
      <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" focusable="false">
        <circle cx="32" cy="32" r="26" strokeDasharray="4 5" />
        <path d="M22 32h20M32 22v20" />
      </svg>
    </span>;
  }
  const variant = AVATAR_ROLES[role].choices.indexOf(option);
  const fullBody = Object.hasOwn(silhouetteArt, option.id) ? silhouetteArt[option.id] : null;
  return <span className={`agent-role-avatar ${animated ? 'agent-role-avatar--motion' : ''}`}
    data-avatar-role={role} data-avatar-design={option.id} aria-hidden="true"
    style={{ '--agent-avatar-color': option.color }}>
    {fullBody ? <svg viewBox="-80 -80 160 160" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" focusable="false"><g className="agent-role-avatar__full-body">{fullBody}</g></svg> : <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" focusable="false">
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
    </svg>}
  </span>;
}
