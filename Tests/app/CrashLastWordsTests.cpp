#include "CrashLastWords.h"

// Windows has its own handler (a minidump, CrashReporter.h) and no signals to
// test; the target still exists there so every OS builds the same list.
#if ! (defined (__unix__) || defined (__APPLE__))

int main() { return 0; }

#else

#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <iostream>
#include <sstream>
#include <string>

#include <pthread.h>
#include <sys/wait.h>

/*
    The crash handler's one rule, pinned by really crashing (issue #142): a
    process that dies inside malloc must still write its last words and end.

    Each case runs this program again as a child that corrupts its own heap
    so that glibc aborts from inside malloc with the arena lock held — the
    state a plugin's heap damage leaves the app in — under a handler shaped
    like JUCE's: call the callback, then SIGKILL. A fresh process rather than
    a fork alone, so the heap being damaged is laid out the same every time;
    and it starts a second thread first, because glibc takes no heap lock at
    all in a single-threaded process. With the real callback the child must be gone
    promptly and the log must name the signal. With a callback that allocates,
    as the old one did, the same child hangs; that control is what shows the
    crash here is the kind that mattered. On a C library that does not abort
    inside malloc the control simply ends too, and says so.
*/

namespace
{
    int failures = 0;

    void expect (bool condition, const char* what)
    {
        if (! condition)
        {
            ++failures;
            std::cerr << "FAIL " << what << "\n";
        }
    }

    using Callback = void (*) (int);

    Callback callback = nullptr;

    /** JUCE's handleCrash, in miniature. */
    void handleCrash (int signum)
    {
        callback (signum);
        ::kill (::getpid(), SIGKILL);
    }

    /** What the handler did before: symbolise into heap memory. */
    void allocatingCallback (int)
    {
       #if defined (__linux__)
        void* frames[32];
        const auto count = ::backtrace (frames, 32);
        if (auto** symbols = ::backtrace_symbols (frames, count))
            std::free (symbols);
       #endif

        // Large enough to need the arena whatever the symbols took, and
        // volatile so the compiler cannot drop the pair.
        void* volatile block = std::malloc (100000);
        std::free (block);
    }

    void* idle (void*)
    {
        for (;;)
            ::pause();
    }

    /** Smashes the links of a freed chunk filed in one of the arena's bins
        and allocates again, which is where glibc notices ("corrupted
        double-linked list", the very abort of issue #142) while holding the
        arena lock. Falls through to a plain abort() on a C library that
        notices nothing. */
    [[noreturn]] void crashInsideMalloc()
    {
        // Too large for the per-thread cache, too small to be mapped. The
        // small allocations between them keep the freed chunks apart.
        constexpr int count = 8;
        const auto sizeOf = [] (int i) { return (std::size_t) (3000 + i * 64); };

        void* volatile chunks[count];
        void* volatile spacers[count];

        for (int i = 0; i < count; ++i)
        {
            chunks[i] = std::malloc (sizeOf (i));
            spacers[i] = std::malloc (64);
        }

        for (int i = 0; i < count; ++i)
            std::free (chunks[i]);

        // A larger request sorts the freed chunks into their bins.
        void* volatile sorter = std::malloc (200000);

        volatile unsigned char* bytes = static_cast<unsigned char*> (chunks[count / 2]);
        for (std::size_t i = 0; i < 4 * sizeof (void*); ++i)
            bytes[i] = 0x41;

        for (int i = 0; i < count; ++i)
        {
            void* volatile again = std::malloc (sizeOf (i) - 16);
            (void) again;
        }

        (void) spacers;
        (void) sorter;
        std::abort();
    }

    enum class Ending { killedByHandler, killedByWatchdog, hung, other };

    /** The child: installs `childCallback` as JUCE would and crashes. */
    [[noreturn]] void runChild (Callback childCallback, const char* logPath)
    {
        // glibc's own "corrupted ..." line would only clutter the output.
        if (std::freopen ("/dev/null", "w", stderr) == nullptr) {}

        plectrify::lastwords::prepare (logPath);
        callback = childCallback;

        for (const auto signum : { SIGABRT, SIGSEGV, SIGBUS })
            ::signal (signum, handleCrash);

        pthread_t thread;
        ::pthread_create (&thread, nullptr, idle, nullptr);

        crashInsideMalloc();
    }

    const char* childFlag = "--crash-child";
    const char* allocatingMode = "allocating";
    const char* realMode = "real";
    const char* self = nullptr;

    /** Runs one crashing child and says how it ended. A child still alive
        after `patienceMs` is taken for hung and removed. */
    Ending crashChild (const char* mode, const std::string& logPath, int patienceMs)
    {
        const auto pid = ::fork();

        if (pid == 0)
        {
            ::execl (self, self, childFlag, mode, logPath.c_str(), (char*) nullptr);
            ::_exit (127);
        }

        if (pid < 0)
            return Ending::other;

        for (int waited = 0; waited < patienceMs; waited += 20)
        {
            int status = 0;

            if (::waitpid (pid, &status, WNOHANG) == pid)
            {
                if (WIFSIGNALED (status) && WTERMSIG (status) == SIGKILL)
                    return Ending::killedByHandler;
                if (WIFSIGNALED (status) && WTERMSIG (status) == SIGALRM)
                    return Ending::killedByWatchdog;
                return Ending::other;
            }

            ::usleep (20 * 1000);
        }

        ::kill (pid, SIGKILL);
        ::waitpid (pid, nullptr, 0);
        return Ending::hung;
    }

    std::string readFile (const std::string& path)
    {
        std::ifstream in (path);
        std::ostringstream text;
        text << in.rdbuf();
        return text.str();
    }

    std::string temporaryLog()
    {
        char path[] = "/tmp/plectrify-lastwords-XXXXXX";
        const auto fd = ::mkstemp (path);
        if (fd >= 0)
            ::close (fd);
        return path;
    }

    void testLastWordsSurviveACrashInsideMalloc()
    {
        const auto log = temporaryLog();

        // Well inside the watchdog: the handler itself must end the process.
        const auto ending = crashChild (realMode, log,
                                        (int) plectrify::lastwords::watchdogSeconds * 1000 - 1000);

        expect (ending == Ending::killedByHandler,
                "a crash inside malloc ends the process, through the handler and not its watchdog");

        const auto text = readFile (log);
        expect (text.find ("CRASH: fatal signal ") != std::string::npos, "the log names the fatal signal");

       #if defined (__linux__)
        const auto firstLine = text.find ('\n');
        expect (firstLine != std::string::npos && text.find ('[', firstLine) != std::string::npos,
                "the log carries the crashing thread's frames");
       #endif

        std::remove (log.c_str());
    }

    void testAnUnwritableLogStillEnds()
    {
        const auto ending = crashChild (realMode, "/nonexistent-directory/plectrify.log", 4000);
        expect (ending == Ending::killedByHandler, "with no log to write, the process still ends");
    }

    /** The control: the same crash under a handler that allocates. */
    void reportWhetherAllocatingHangs()
    {
        const auto log = temporaryLog();
        const auto ending = crashChild (allocatingMode, log, 1500);
        std::remove (log.c_str());

        if (ending == Ending::hung)
            std::cout << "control: a handler that allocates hangs on this crash, as issue #142 saw\n";
        else
            std::cout << "note: this C library did not abort inside malloc; "
                         "the deadlock itself was not exercised here\n";
    }

    void testNumbers()
    {
        const auto log = temporaryLog();
        const auto fd = ::open (log.c_str(), O_WRONLY | O_TRUNC);

        for (const auto value : { 0, 6, 11, 139, -7 })
        {
            plectrify::lastwords::detail::writeNumber (fd, value);
            plectrify::lastwords::detail::writeLiteral (fd, " ");
        }

        ::close (fd);
        expect (readFile (log) == "0 6 11 139 -7 ", "signal numbers are written in decimal");
        std::remove (log.c_str());
    }
}

int main (int argc, char** argv)
{
    if (argc == 4 && std::strcmp (argv[1], childFlag) == 0)
        runChild (std::strcmp (argv[2], allocatingMode) == 0 ? allocatingCallback
                                                             : plectrify::lastwords::write,
                  argv[3]);

    self = argv[0];

    testNumbers();
    testLastWordsSurviveACrashInsideMalloc();
    testAnUnwritableLogStillEnds();
    reportWhetherAllocatingHangs();

    if (failures == 0)
        std::cout << "CrashLastWords tests passed\n";

    return failures == 0 ? 0 : 1;
}

#endif
