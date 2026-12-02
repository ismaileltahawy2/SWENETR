import type { SVGProps } from "react";

type StubIconProps = SVGProps<SVGSVGElement> & { size?: number | string };

function StubIcon({ size, ...props }: StubIconProps) {
  return <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" {...props} />;
}

// Quanta declares the branded icon package as optional. Component tests use a
// deterministic SVG stub so the package remains testable when that optional
// private dependency is not installed in a clean CI environment.
export const IconChevronDownMediumOutlined = StubIcon;
export const IconPlusMediumOutlined = StubIcon;
export const IconCrossMediumOutlined = StubIcon;
export const IconCircleOutlined = StubIcon;
export const IconChevronLeftMediumOutlined = StubIcon;
export const IconFolder1Outlined = StubIcon;
export const IconChevronGrabberVerticalOutlined = StubIcon;
export const IconCircleCheckOutlined = StubIcon;
export const IconCircleInfoOutlined = StubIcon;
export const IconCircleXOutlined = StubIcon;
export const IconMagnifyingGlassOutlined = StubIcon;
export const IconPinFilledThin = StubIcon;
