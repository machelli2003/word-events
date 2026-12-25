import * as S from "@radix-ui/react-switch";

export const Switch = (props: S.SwitchProps) => (
  <S.Root {...props} className="relative h-6 w-11 shrink-0 rounded-full bg-[#8b908a] transition-colors disabled:opacity-50 data-[state=checked]:bg-bronze">
    <S.Thumb className="block size-5 translate-x-0.5 rounded-full bg-white shadow transition-transform data-[state=checked]:translate-x-[1.375rem]" />
  </S.Root>
);
