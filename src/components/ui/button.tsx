import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/utils/cn';

/** Tombol bergaya iOS 26: bentuk kapsul, efek tekan, dan varian kaca. */
export const buttonVariants = cva(
  'press inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full text-sm font-semibold tracking-[-0.01em] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-navy-500/30 disabled:pointer-events-none disabled:opacity-40 [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        default: 'bg-ios-blue text-white hover:bg-[#0a84ff] shadow-[0_6px_16px_-6px_rgb(0_122_255/0.6),inset_0_1px_0_rgb(255_255_255/0.3)]',
        secondary: 'bg-ios-fill text-navy-700 hover:bg-[rgb(120_120_128/0.18)]',
        outline: 'glass-thin text-slate-900 hover:bg-white/70',
        ghost: 'text-navy-700 hover:bg-ios-fill',
        destructive: 'bg-ios-red text-white hover:bg-[#ff453a] shadow-[0_6px_16px_-6px_rgb(255_59_48/0.6),inset_0_1px_0_rgb(255_255_255/0.3)]',
        warning: 'bg-ios-orange text-white hover:bg-[#ff9f0a] shadow-[0_6px_16px_-6px_rgb(255_149_0/0.6),inset_0_1px_0_rgb(255_255_255/0.3)]',
        success: 'bg-ios-green text-white hover:bg-[#30d158] shadow-[0_6px_16px_-6px_rgb(52_199_89/0.6),inset_0_1px_0_rgb(255_255_255/0.3)]',
        link: 'text-navy-700 underline-offset-4 hover:underline px-0',
      },
      size: {
        default: 'h-10 px-5',
        sm: 'h-8 px-3.5 text-xs',
        lg: 'h-12 px-7 text-base',
        icon: 'h-10 w-10',
        'icon-sm': 'h-8 w-8',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';
