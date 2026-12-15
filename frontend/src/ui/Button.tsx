// Kept for the screens not yet rebuilt: the same API, now the reading's `.btn` (ui/ground/Form.tsx). `primary` was the default here; it stays the default.
import { Button as Base, type ButtonProps as BaseProps } from './ground/Form';

export type ButtonProps = BaseProps;
export function Button({ variant = 'primary', ...rest }: ButtonProps) { return <Base variant={variant} {...rest} />; }
