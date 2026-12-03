export function Brand({ size = 56 }: { size?: number }) {
  return <img src={`${import.meta.env.BASE_URL}favicon.svg`} width={size} height={size} alt="" className="brand-mark" />;
}
