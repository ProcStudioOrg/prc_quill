import Quill from 'quill';

// Import parchment through Quill so we share the exact copy Quill's
// registry uses (a second parchment instance would break instanceof
// checks and silently disable the attributor).
const { ClassAttributor, Scope } = Quill.import('parchment') as any;

const LockedAttribute = new ClassAttributor('locked', 'ql-locked', {
  scope: Scope.BLOCK,
  whitelist: ['true'],
});

export default LockedAttribute;
