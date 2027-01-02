// Presentation catalogue only. Game-specific launch and runtime authority remain with the daughters.
export const registry = Object.freeze([
  {
    id: 'starfield', title: 'Starfield', shortTitle: 'Starfield', theme: 'orbit',
    daughter: { type: 'existing-splash', title: 'Starfield VR', shortcut: 'Starfield VR.lnk',
      description: 'Open the existing native Starfield splash; its provider cards, profiles and resource admission remain unchanged.' },
    iconSource: 'game-executable',
    evidence: { label: 'Installer source inspected', date: '2026-12-22', url: 'https://github.com/Cheekyfellastef/stephan-os/blob/6b6decd113751936098ece829bbe2fc7dc94076c/scripts/windows/install-starfield-vr-desktop-shortcut.ps1' },
    technology: [
      ['Stereo & rendering', 'Keep full-stereo and alternate-eye experiments in the Starfield daughter.'],
      ['Input', 'Xbox and Quest Touch integration are separate research capabilities.'],
      ['Delivery', 'Existing profile, provider selection and native monitor contracts remain authoritative.']
    ]
  },
  {
    id: 'rdr2', title: 'Red Dead Redemption 2', shortTitle: 'RDR2', theme: 'frontier',
    daughter: { type: 'launcher-workspace', title: 'RDR2 VR', shortcut: 'RDR2 VR - Hands Free.lnk',
      description: 'Dedicated daughter workspace around the existing hands-free launcher. That launcher starts the game directly; it is not itself a splash.' },
    iconSource: 'game-executable',
    evidence: { label: 'Launcher installation recorded; game acknowledgement unverified', date: '2026-12-21', url: 'https://github.com/Cheekyfellastef/stephan-os/issues/3708#issuecomment-7928307061' },
    technology: [
      ['Vulkan image tracking', 'Underlying 128-entry tracking defect remains open; acknowledgement is not a repair.'],
      ['Gaming Governor', 'Use the existing RDR2 resource and process observation path. Runtime protection remains unverified here.'],
      ['Input & comfort', 'Track Xbox, future Quest Touch, stereo and seated VR work independently.']
    ]
  }
]);
export const RDR2_RECORDED_TARGET_HASH = '98beb56cc6b094a9d87d5965efc68b815c1fba450bd03a9e7adb49136391b70d';
