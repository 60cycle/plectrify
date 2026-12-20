#pragma once

#if defined (__unix__) || defined (__APPLE__)

#include <csignal>
#include <cstddef>
#include <fcntl.h>
#include <unistd.h>

#if defined (__linux__)
 #include <execinfo.h>
#endif

/**
    The last words of a process dying on a fatal signal, written without
    allocating and without taking a lock (issue #142).

    A crash handler runs on whatever the crashing thread was in the middle of,
    and the commonest fatal signal an audio host sees is glibc's own abort on
    a heap some plugin corrupted — raised from inside malloc, with the arena
    lock held. Anything in the handler that allocates then waits on a lock its
    own thread holds, forever: the process neither dies nor logs, and the user
    is left with a frozen window. That is what JUCE's getStackBacktrace
    (backtrace_symbols, juce::String) and juce::Logger did here.

    So everything the handler needs is made ready beforehand, by `prepare`:
    the log is opened and its descriptor kept, and backtrace() is called once,
    since its first call loads libgcc, which allocates. The handler itself
    (`write`) then uses only write(2), backtrace() and backtrace_symbols_fd(),
    after arming an alarm that ends the process should even that get stuck.

    Deliberately free of JUCE, so the rule can be pinned by a test that really
    crashes a child process (Plectrify.CrashLastWords).

    `prepare` on the message thread, once, at startup; `write` from the signal
    handler, on whichever thread crashed.
*/
namespace plectrify::lastwords
{
    /** The log the last words go to, or -1 while there is none. */
    inline int logDescriptor = -1;

    /** How long the handler may take before the process is ended anyway. */
    inline constexpr unsigned watchdogSeconds = 5;

    /** Opens `logPath` for appending and warms backtrace(). A log that cannot
        be opened leaves the handler silent, never stuck. */
    inline void prepare (const char* logPath)
    {
        if (logDescriptor >= 0)
            ::close (logDescriptor);

        logDescriptor = ::open (logPath, O_WRONLY | O_APPEND | O_CREAT | O_CLOEXEC, 0644);

       #if defined (__linux__)
        void* frames[1];
        (void) ::backtrace (frames, 1);
       #endif
    }

    namespace detail
    {
        inline void writeAll (int fd, const char* text, std::size_t length)
        {
            while (length > 0)
            {
                const auto written = ::write (fd, text, length);

                if (written <= 0)
                    return;

                text += written;
                length -= (std::size_t) written;
            }
        }

        template <std::size_t N>
        void writeLiteral (int fd, const char (&text)[N])
        {
            writeAll (fd, text, N - 1);
        }

        /** A signal number in decimal, without printf. */
        inline void writeNumber (int fd, int value)
        {
            char digits[12];
            auto* end = digits + sizeof (digits);
            auto* p = end;
            auto rest = value < 0 ? 0u - (unsigned) value : (unsigned) value;

            do
            {
                *--p = (char) ('0' + rest % 10);
                rest /= 10;
            }
            while (rest != 0);

            if (value < 0)
                *--p = '-';

            writeAll (fd, p, (std::size_t) (end - p));
        }
    }

    /** The handler's whole job: one line naming the signal and, on Linux,
        the crashing thread's frames. Async-signal-safe. Frames read
        "Plectrify(+0x…)": `addr2line -fCe <that binary> 0x…` names them,
        against the same build. */
    inline void write (int signum)
    {
        // First, so nothing below can keep a dying process alive. The default
        // action is restored in case a plugin installed a handler of its own.
        ::signal (SIGALRM, SIG_DFL);
        ::alarm (watchdogSeconds);

        const auto fd = logDescriptor;

        if (fd < 0)
            return;

        detail::writeLiteral (fd, "CRASH: fatal signal ");
        detail::writeNumber (fd, signum);

       #if defined (__linux__)
        detail::writeLiteral (fd, "\n");

        void* frames[128];
        const auto count = ::backtrace (frames, 128);
        ::backtrace_symbols_fd (frames, count, fd);
       #else
        detail::writeLiteral (fd, " — see the macOS crash report\n");
       #endif
    }
}

#endif
