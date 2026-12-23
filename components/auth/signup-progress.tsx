const steps = ["Create account", "Email", "Phone"] as const;

export function SignupProgress({step}: {step: 1 | 2 | 3}) {
  return <div className="signup-progress">
    <span>Step {step} of 3 · {steps[step - 1]}</span>
    <div aria-hidden="true">
      {steps.map((label, index) => <i key={label} data-active={index < step} />)}
    </div>
  </div>;
}
