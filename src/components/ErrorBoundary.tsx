import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'Something went wrong.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Wriary ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage =
        'Something went wrong while loading your diary data.';
      try {
        const parsed = JSON.parse(this.state.message);
        if (parsed?.error) {
          friendlyMessage = `Access or sync error: ${parsed.error}`;
        }
      } catch {
        // Non-JSON error
      }

      return (
        <div className="min-h-screen bg-[#FFFDF9] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E5E7EB] rounded-[20px] p-6 diary-card-shadow space-y-4">
            <h2 className="font-display text-[1.5rem] font-bold text-[#1F2937]">
              Could not complete this step
            </h2>
            <p className="text-[1.125rem] text-[#374151] leading-[1.6]">
              {friendlyMessage}
            </p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="w-full min-h-[48px] px-5 py-3 bg-[#5B3EE0] text-white text-[1rem] font-bold rounded-xl hover:bg-[#4C30C9] transition-colors cursor-pointer"
            >
              Return to Wriary
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
