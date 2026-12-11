/**
 * JSX typing for the CDN-loaded `<model-viewer>` web component (`layout.tsx`).
 *
 * **The attribute list is a CLOSED allowlist, and that is load-bearing twice over.** An attribute
 * that is not declared here fails `npx tsc --noEmit`, which CI runs as its own step — so adding a
 * `<model-viewer>` attribute means editing this file in the same pass.
 *
 * ## Why `ar`, `ar-modes` and `ar-scale` are NOT declared (Q57)
 *
 * `PHILVIEW_System_Scope.md` §14 lists **"AR support on web browsers" as out of scope** —
 * AR is mobile-only by constraint, because it needs the phone camera. Those three attributes were
 * declared here until 2026-09-14 and **no call site used them**, so the code was in scope while the
 * type declaration was not.
 *
 * That is the opposite of a guard. `<model-viewer ar>` on `PropertyDetailPage` would have
 * typechecked clean and put AR on web, silently, and `tsc` is the ONLY mechanical check this
 * constraint has anywhere in the repo. Removing the declarations points it the right way: the scope
 * rule is now a build error rather than a comment.
 *
 * **So if you are here because `ar` / `ar-modes` / `ar-scale` failed to typecheck: that is this file
 * working.** Do not re-add them to make an error go away — the constraint is a thesis-scope
 * decision, not a typing gap. Changing it is a scope change first and a type change second.
 *
 * Both current call sites (`PropertyDetailPage.tsx`, `InteriorLayoutPreview.tsx`) use only
 * `camera-controls`, `auto-rotate` and `shadow-intensity`.
 */
import 'react';

declare module 'react' {
  namespace JSX {
    interface IntrinsicElements {
      'model-viewer': React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string;
        alt?: string;
        poster?: string;
        loading?: 'auto' | 'lazy' | 'eager';
        'camera-controls'?: boolean | '';
        'auto-rotate'?: boolean | '';
        'auto-rotate-delay'?: number;
        'rotation-per-second'?: string;
        'shadow-intensity'?: string;
        'shadow-softness'?: string;
        'environment-image'?: string;
        exposure?: string;
        // `ar`, `ar-modes` and `ar-scale` are deliberately absent -- scope §14. See the header.
        'min-camera-orbit'?: string;
        'max-camera-orbit'?: string;
        'field-of-view'?: string;
        'interaction-prompt'?: string;
      };
    }
  }
}
