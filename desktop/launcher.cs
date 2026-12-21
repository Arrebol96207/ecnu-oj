// 华师机考工作台 — 单文件便携 EXE 的 GUI 启动器（.NET Framework csc 编译，目标 winexe，无控制台窗口）
// 首次运行把内嵌的 gzip 引擎释放到 %LOCALAPPDATA%\ecnu-oj-workbench\bin，再以隐藏窗口启动它。
using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;

class EcncLauncher
{
    const string AppTitle = "华师机考工作台";
    const string AppFolder = "ecnu-oj-workbench";
    const string EngineResource = "ecnu-oj.engine.gz";
    const string EngineFile = "ecnu-oj-server-@@VERSION@@.exe";

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);

    static void Show(string text, uint type)
    {
        try { MessageBoxW(IntPtr.Zero, text, AppTitle, type); } catch { }
    }

    static string RootDir()
    {
        string custom = Environment.GetEnvironmentVariable("OJ_EXE_DATA_DIR");
        if (!string.IsNullOrWhiteSpace(custom)) return Path.GetFullPath(custom);
        string local = Environment.GetEnvironmentVariable("LOCALAPPDATA");
        if (string.IsNullOrWhiteSpace(local)) local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (string.IsNullOrWhiteSpace(local))
        {
            string profile = Environment.GetEnvironmentVariable("USERPROFILE");
            if (!string.IsNullOrWhiteSpace(profile)) local = Path.Combine(profile, "AppData", "Local");
        }
        if (string.IsNullOrWhiteSpace(local)) throw new Exception("无法确定本机应用数据目录（LOCALAPPDATA）。");
        string preferred = Path.Combine(local, AppFolder);
        try { Directory.CreateDirectory(preferred); return preferred; } catch { }
        // 极端情况（企业策略/受限账户/便携环境）写不了 LocalAppData：退回 EXE 旁的便携数据目录。
        string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
        string fallback = Path.Combine(exeDir, AppFolder + "-data");
        Directory.CreateDirectory(fallback);
        return fallback;
    }

    static void Log(string message)
    {
        try
        {
            string root = RootDir();
            Directory.CreateDirectory(root);
            File.AppendAllText(Path.Combine(root, "launcher.log"), "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + "\r\n");
        }
        catch { }
    }

    static void Main(string[] args)
    {
        try
        {
            using (Mutex mutex = new Mutex(false, "Local\\ecnu-oj-workbench-launcher"))
            {
                bool acquired = false;
                try { acquired = mutex.WaitOne(30000); }
                catch (AbandonedMutexException) { acquired = true; }
                if (!acquired)
                {
                    Show("华师机考工作台正在启动，请稍候再试。", 0x40);
                    return;
                }
                try { Run(); }
                finally { try { mutex.ReleaseMutex(); } catch { } }
            }
        }
        catch (Exception error)
        {
            Log("ERROR " + error.ToString());
            Show("华师机考工作台启动失败：\n\n" + error.Message, 0x10);
        }
    }

    static void Run()
    {
        string root = RootDir();
        Log("launcher start root=" + root);
        string bin = Path.Combine(root, "bin");
        Directory.CreateDirectory(bin);
        string engine = Path.Combine(bin, EngineFile);
        string complete = engine + ".complete";

        if (!File.Exists(engine) || !File.Exists(complete))
        {
            Log("extracting engine to " + engine);
            string temp = engine + ".tmp-" + Process.GetCurrentProcess().Id;
            using (Stream resource = Assembly.GetExecutingAssembly().GetManifestResourceStream(EngineResource))
            {
                if (resource == null) throw new Exception("安装包损坏：找不到内置引擎资源。");
                using (GZipStream gzip = new GZipStream(resource, CompressionMode.Decompress))
                using (FileStream output = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    gzip.CopyTo(output);
                }
            }
            if (File.Exists(engine)) File.Delete(engine);
            File.Move(temp, engine);
            File.WriteAllText(complete, "ok");
            Log("engine extracted");
        }

        ProcessStartInfo info = new ProcessStartInfo();
        info.FileName = engine;
        info.WorkingDirectory = root;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.WindowStyle = ProcessWindowStyle.Hidden;
        try { info.EnvironmentVariables["NODE_NO_WARNINGS"] = "1"; } catch { }
        try { info.EnvironmentVariables["OJ_EXE_DATA_DIR"] = root; } catch { }

        Process child = Process.Start(info);
        if (child == null) throw new Exception("无法启动内置本地服务进程。");
        Log("engine started pid=" + child.Id);
        if (child.WaitForExit(5000) && child.ExitCode != 0)
        {
            string log = Path.Combine(root, "data", "engine.log");
            string tail = "";
            try
            {
                if (File.Exists(log))
                {
                    string text = File.ReadAllText(log);
                    tail = text.Length > 1800 ? text.Substring(text.Length - 1800) : text;
                }
            }
            catch { }
            Show("本地服务启动失败（退出码 " + child.ExitCode + "）。\n\n" + tail + "\n\n日志：" + log, 0x10);
        }
    }
}
