// 华师机考工作台 — 单文件安装/便携 EXE 的 GUI 启动器（.NET Framework csc 编译，目标 winexe，无控制台窗口）
// 首次运行：默认引导安装到 C 盘（当前用户 AppData\Local）或 D 盘，并可选择是否创建桌面快捷方式；
// 已安装版本直接从安装目录启动；自动化/免浏览器环境保持旧便携行为。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

class EcncLauncher
{
    const string AppTitle = "华师机考工作台";
    const string AppFolder = "ecnu-oj-workbench";
    const string EngineResource = "ecnu-oj.engine.gz";
    const string EngineFile = "ecnu-oj-server-@@VERSION@@.exe";
    const string AppVersion = "@@VERSION@@";
    const string MarkerFile = "install.marker";
    const string InstalledExeName = "华师机考工作台.exe";
    const string RegistryPath = @"Software\ecnu-oj-Workbench";

    [DllImport("user32.dll", CharSet = CharSet.Unicode)]
    static extern int MessageBoxW(IntPtr hWnd, string text, string caption, uint type);

    static void Show(string text, uint type)
    {
        try { MessageBoxW(IntPtr.Zero, text, AppTitle, type); } catch { }
    }

    static string Env(string name)
    {
        try { return Environment.GetEnvironmentVariable(name) ?? ""; } catch { return ""; }
    }

    static bool EnvTrue(string name)
    {
        string v = Env(name).Trim().ToLowerInvariant();
        return v == "1" || v == "true" || v == "yes" || v == "on";
    }

    static bool EnsureWritable(string dir)
    {
        try
        {
            Directory.CreateDirectory(dir);
            string probe = Path.Combine(dir, ".write-probe-" + Process.GetCurrentProcess().Id + "-" + DateTime.Now.Ticks);
            File.WriteAllText(probe, "ok");
            File.Delete(probe);
            return true;
        }
        catch { return false; }
    }

    static string ExeDir()
    {
        try { return Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location); } catch { return ""; }
    }

    static string LocalDataDir()
    {
        string local = Env("LOCALAPPDATA");
        if (String.IsNullOrWhiteSpace(local)) local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        if (String.IsNullOrWhiteSpace(local))
        {
            string profile = Env("USERPROFILE");
            if (!String.IsNullOrWhiteSpace(profile)) local = Path.Combine(profile, "AppData", "Local");
        }
        return local ?? "";
    }

    static string DefaultCDir() { return Path.Combine(LocalDataDir(), AppFolder); }
    static string DefaultDDir() { return Path.Combine("D:\\", AppFolder); }

    static bool IsInstalledHere(string dir)
    {
        try { return File.Exists(Path.Combine(dir, MarkerFile)); } catch { return false; }
    }

    static string RootDir()
    {
        string custom = Env("OJ_EXE_DATA_DIR");
        if (!String.IsNullOrWhiteSpace(custom)) return Path.GetFullPath(custom);
        string exeDir = ExeDir();
        // v6.3+ 安装版：本体（启动器 + bin + runtime + data）都在所选 C / D 安装目录。
        if (IsInstalledHere(exeDir)) return exeDir;
        string local = LocalDataDir();
        // v2.5.0 曾把数据放在 LocalAppData；仅在它还是旧数据目录（不是 v6.3 安装根）时沿用。
        if (!String.IsNullOrWhiteSpace(local))
        {
            string legacy = Path.Combine(local, AppFolder);
            if (!IsInstalledHere(legacy) && Directory.Exists(Path.Combine(legacy, "data")) && EnsureWritable(legacy)) return legacy;
        }
        // 旧便携模式：EXE 同级的 ecnu-oj-workbench-data。
        try
        {
            string portable = Path.Combine(exeDir, AppFolder + "-data");
            if (EnsureWritable(portable)) return portable;
        }
        catch { }
        if (!String.IsNullOrWhiteSpace(local))
        {
            string preferred = Path.Combine(local, AppFolder);
            if (EnsureWritable(preferred)) return preferred;
        }
        throw new Exception("无法创建应用数据目录。请把 EXE 放到你有写入权限的文件夹，或选择安装到 C / D 盘。");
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

    static void LogTo(string root, string message)
    {
        try
        {
            Directory.CreateDirectory(root);
            File.AppendAllText(Path.Combine(root, "launcher.log"), "[" + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "] " + message + "\r\n");
        }
        catch { }
    }

    // ── 安装元信息 ─────────────────────────────────────────────
    class InstallMeta { public string Dir = ""; public string Version = ""; public bool Shortcut = true; }

    static InstallMeta ReadInstallMeta()
    {
        InstallMeta meta = new InstallMeta();
        try
        {
            using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RegistryPath))
            {
                if (key != null)
                {
                    meta.Dir = Convert.ToString(key.GetValue("InstallDir") ?? "");
                    meta.Version = Convert.ToString(key.GetValue("Version") ?? "");
                    object sc = key.GetValue("Shortcut");
                    if (sc != null) meta.Shortcut = Convert.ToInt32(sc) != 0;
                }
            }
        }
        catch { }
        return meta;
    }

    static void SaveInstallMeta(string dir, bool shortcut)
    {
        try
        {
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(RegistryPath))
            {
                if (key != null)
                {
                    key.SetValue("InstallDir", dir, RegistryValueKind.String);
                    key.SetValue("Version", AppVersion, RegistryValueKind.String);
                    key.SetValue("Shortcut", shortcut ? 1 : 0, RegistryValueKind.DWord);
                }
            }
        }
        catch { }
    }

    static int CompareVersions(string a, string b)
    {
        try { return new Version(a).CompareTo(new Version(b)); }
        catch { return String.CompareOrdinal(a ?? "", b ?? ""); }
    }

    static void LaunchInstalled(string exePath, string workDir)
    {
        ProcessStartInfo info = new ProcessStartInfo();
        info.FileName = exePath;
        info.WorkingDirectory = workDir;
        // 不使用 ShellExecute：避免从网络/下载目录复制来的 EXE 触发“打开文件 - 安全警告”模态框。
        info.UseShellExecute = false;
        Process.Start(info);
    }

    // ── 桌面快捷方式（通过 WScript.Shell COM，支持中文桌面与 OneDrive 桌面路径）──
    static string DesktopShortcutPath() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), AppTitle + ".lnk"); }

    static object MakeShell()
    {
        Type shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType == null) throw new Exception("系统不支持 WScript.Shell");
        return Activator.CreateInstance(shellType);
    }

    static void CreateDesktopShortcut(string targetExe, string workDir)
    {
        string lnk = DesktopShortcutPath();
        Type shellType = Type.GetTypeFromProgID("WScript.Shell");
        if (shellType == null) throw new Exception("系统不支持 WScript.Shell");
        object shell = Activator.CreateInstance(shellType);
        object sc = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
        if (sc == null) throw new Exception("无法创建快捷方式对象");
        Type scType = sc.GetType();
        scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, sc, new object[] { targetExe });
        scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, sc, new object[] { workDir });
        scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, sc, new object[] { targetExe + ",0" });
        scType.InvokeMember("Description", BindingFlags.SetProperty, null, sc, new object[] { "华师机考 · 一体化备考工作台（" + AppVersion + "）" });
        scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, sc, null);
        try { Marshal.FinalReleaseComObject(sc); Marshal.FinalReleaseComObject(shell); } catch { }
    }

    static void RemoveOldShortcutIfOurs()
    {
        try
        {
            string lnk = DesktopShortcutPath();
            if (!File.Exists(lnk)) return;
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            if (shellType == null) return;
            object shell = Activator.CreateInstance(shellType);
            object sc = shellType.InvokeMember("CreateShortcut", BindingFlags.InvokeMethod, null, shell, new object[] { lnk });
            if (sc == null) return;
            string target = Convert.ToString(sc.GetType().InvokeMember("TargetPath", BindingFlags.GetProperty, null, sc, null) ?? "");
            try { Marshal.FinalReleaseComObject(sc); Marshal.FinalReleaseComObject(shell); } catch { }
            string name = Path.GetFileName(target);
            bool ours = String.Equals(name, InstalledExeName, StringComparison.OrdinalIgnoreCase) ||
                        (name.StartsWith("ecnu-oj-", StringComparison.OrdinalIgnoreCase) && name.EndsWith("-portable.exe", StringComparison.OrdinalIgnoreCase));
            if (ours) File.Delete(lnk);
        }
        catch { }
    }

    // ── 旧版数据迁移：只复制 data（不含 tmp / updates），不覆盖已有安装数据 ──
    static bool HasData(string dir)
    {
        try { return Directory.Exists(dir) && Directory.GetFileSystemEntries(dir).Length > 0; } catch { return false; }
    }

    static void CopyDirectory(string src, string dst, bool skipTransient)
    {
        Directory.CreateDirectory(dst);
        foreach (string file in Directory.GetFiles(src))
        {
            File.Copy(file, Path.Combine(dst, Path.GetFileName(file)), true);
        }
        foreach (string sub in Directory.GetDirectories(src))
        {
            string name = Path.GetFileName(sub);
            if (skipTransient && (String.Equals(name, "tmp", StringComparison.OrdinalIgnoreCase) || String.Equals(name, "updates", StringComparison.OrdinalIgnoreCase))) continue;
            CopyDirectory(sub, Path.Combine(dst, name), false);
        }
    }

    static void MigrateLegacyData(string srcExeDir, string targetRoot)
    {
        string destData = Path.Combine(targetRoot, "data");
        if (HasData(destData)) return;
        string side = Path.Combine(srcExeDir, AppFolder + "-data", "data");
        string local = Path.Combine(LocalDataDir(), AppFolder, "data");
        string source = null;
        if (HasData(side)) source = side;
        else if (HasData(local) && !String.Equals(Path.GetFullPath(local), Path.GetFullPath(destData), StringComparison.OrdinalIgnoreCase)) source = local;
        if (source == null) return;
        try
        {
            CopyDirectory(source, destData, true);
            LogTo(targetRoot, "legacy data migrated from " + source);
        }
        catch (Exception e)
        {
            LogTo(targetRoot, "data migration failed: " + e.Message);
        }
    }

    static void InstallAndRelaunch(string srcExeDir, string targetRoot, bool createShortcut)
    {
        if (String.IsNullOrWhiteSpace(targetRoot)) throw new Exception("没有选择安装目录。");
        targetRoot = Path.GetFullPath(targetRoot);
        if (!EnsureWritable(targetRoot)) throw new Exception("无法写入安装目录：\n" + targetRoot + "\n\n请检查磁盘权限，或改选 C / D 盘。");
        MigrateLegacyData(srcExeDir, targetRoot);
        string srcExe = Assembly.GetExecutingAssembly().Location;
        string dstExe = Path.Combine(targetRoot, InstalledExeName);
        if (!String.Equals(Path.GetFullPath(srcExe), Path.GetFullPath(dstExe), StringComparison.OrdinalIgnoreCase))
        {
            string temp = dstExe + ".new-" + Process.GetCurrentProcess().Id;
            try
            {
                File.Copy(srcExe, temp, true);
                if (File.Exists(dstExe)) File.Delete(dstExe);
                File.Move(temp, dstExe);
            }
            catch (Exception e)
            {
                try { if (File.Exists(temp)) File.Delete(temp); } catch { }
                throw new Exception("无法写入安装文件：\n" + dstExe + "\n\n如果旧版本正在运行，请先关闭它（或使用应用内检查更新），再重试。\n详情：" + e.Message);
            }
        }
        File.WriteAllText(Path.Combine(targetRoot, MarkerFile), "installed=" + AppTitle + "\r\nversion=" + AppVersion + "\r\n");
        SaveInstallMeta(targetRoot, createShortcut);
        string shortcutError = "";
        if (createShortcut)
        {
            try { CreateDesktopShortcut(dstExe, targetRoot); }
            catch (Exception e) { shortcutError = e.Message; LogTo(targetRoot, "shortcut failed: " + e.Message); }
        }
        else
        {
            RemoveOldShortcutIfOurs();
        }
        LogTo(targetRoot, "installed version=" + AppVersion + " root=" + targetRoot + " shortcut=" + createShortcut);
        if (shortcutError.Length > 0 && !EnvTrue("OJ_EXE_NO_BROWSER"))
        {
            Show("已安装到：\n" + targetRoot + "\n\n但创建桌面快捷方式失败：\n" + shortcutError + "\n\n仍可从安装目录直接启动。", 0x30);
        }
        LaunchInstalled(dstExe, targetRoot);
    }

    // ── 首次安装对话框 ─────────────────────────────────────────
    class InstallOptions { public string Mode = "cancel"; public string Directory = ""; public bool Shortcut = true; }

    static InstallOptions ShowInstaller()
    {
        InstallOptions result = new InstallOptions();
        string cDir = DefaultCDir();
        string dDir = DefaultDDir();
        bool dOk = false;
        bool dProbeCreated = false;
        try {
            if (Directory.Exists("D:\\")) {
                bool existedBefore = Directory.Exists(dDir);
                dOk = EnsureWritable(dDir);
                if (dOk && !existedBefore && Directory.Exists(dDir)) dProbeCreated = true;
            }
        } catch { dOk = false; }
        InstallMeta meta = ReadInstallMeta();
        bool existingD = meta.Dir.Length > 0 && String.Equals(Path.GetFullPath(meta.Dir), Path.GetFullPath(dDir), StringComparison.OrdinalIgnoreCase);
        bool useD = dOk && existingD;
        bool shortcut = meta.Shortcut;
        if (!File.Exists(DesktopShortcutPath()) && meta.Dir.Length == 0) shortcut = true;

        using (Form form = new Form())
        {
            form.Text = AppTitle + " · 安装";
            form.ClientSize = new Size(580, 390);
            form.StartPosition = FormStartPosition.CenterScreen;
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.BackColor = Color.FromArgb(246, 247, 249);
            form.Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Regular);
            form.TopMost = true;

            Label kicker = new Label();
            kicker.Text = "选择安装位置";
            kicker.Font = new Font("Microsoft YaHei UI", 8.5F, FontStyle.Bold);
            kicker.ForeColor = Color.FromArgb(37, 99, 235);
            kicker.AutoSize = true;
            kicker.Location = new Point(28, 22);
            form.Controls.Add(kicker);

            Label title = new Label();
            title.Text = "把华师机考工作台安装到本机";
            title.Font = new Font("Microsoft YaHei UI", 14F, FontStyle.Bold);
            title.ForeColor = Color.FromArgb(22, 26, 34);
            title.AutoSize = true;
            title.Location = new Point(26, 44);
            form.Controls.Add(title);

            Label desc = new Label();
            desc.Text = "本体文件（启动器、运行时、题库与学习数据）会放到所选目录，下载的安装程序之后可以删除。\n更新时会替换安装目录里的本体，学习记录保留。";
            desc.ForeColor = Color.FromArgb(102, 112, 133);
            desc.AutoSize = false;
            desc.Size = new Size(524, 42);
            desc.Location = new Point(28, 78);
            form.Controls.Add(desc);

            RadioButton rbC = new RadioButton();
            rbC.Text = "C 盘（推荐，当前用户，无需管理员权限）\r\n" + cDir;
            rbC.AutoSize = false;
            rbC.Size = new Size(524, 46);
            rbC.Location = new Point(28, 132);
            rbC.Checked = !useD;
            rbC.AccessibleName = "安装到 C 盘";
            form.Controls.Add(rbC);

            RadioButton rbD = new RadioButton();
            rbD.Text = dOk ? ("D 盘\r\n" + dDir) : "D 盘不可用（未检测到 D 盘或当前目录不可写）";
            rbD.AutoSize = false;
            rbD.Size = new Size(524, 46);
            rbD.Location = new Point(28, 186);
            rbD.Enabled = dOk;
            rbD.Checked = useD;
            rbD.AccessibleName = "安装到 D 盘";
            form.Controls.Add(rbD);

            Label pathNote = new Label();
            pathNote.Text = "C 盘位置为当前用户的本地应用目录；D 盘位置为 D:\\ 下的工作台目录。";
            pathNote.ForeColor = Color.FromArgb(102, 112, 133);
            pathNote.Font = new Font("Microsoft YaHei UI", 8F, FontStyle.Regular);
            pathNote.AutoSize = false;
            pathNote.Size = new Size(524, 22);
            pathNote.Location = new Point(48, 238);
            form.Controls.Add(pathNote);

            CheckBox chkShortcut = new CheckBox();
            chkShortcut.Text = "在桌面创建快捷方式";
            chkShortcut.Checked = shortcut;
            chkShortcut.AutoSize = true;
            chkShortcut.Location = new Point(28, 274);
            form.Controls.Add(chkShortcut);

            Label shortcutNote = new Label();
            shortcutNote.Text = "你可以之后在桌面找到「华师机考工作台」；不勾选则只从安装目录或安装程序启动。";
            shortcutNote.ForeColor = Color.FromArgb(102, 112, 133);
            shortcutNote.Font = new Font("Microsoft YaHei UI", 8F, FontStyle.Regular);
            shortcutNote.AutoSize = false;
            shortcutNote.Size = new Size(524, 22);
            shortcutNote.Location = new Point(48, 300);
            form.Controls.Add(shortcutNote);

            Button btnInstall = new Button();
            btnInstall.Text = "安装并启动";
            btnInstall.DialogResult = DialogResult.OK;
            btnInstall.SetBounds(300, 340, 128, 34);
            btnInstall.BackColor = Color.FromArgb(37, 99, 235);
            btnInstall.ForeColor = Color.White;
            btnInstall.FlatStyle = FlatStyle.Flat;
            btnInstall.FlatAppearance.BorderSize = 0;
            btnInstall.Font = new Font("Microsoft YaHei UI", 9F, FontStyle.Bold);
            form.Controls.Add(btnInstall);
            form.AcceptButton = btnInstall;

            Button btnPortable = new Button();
            btnPortable.Text = "暂不安装，便携运行";
            btnPortable.DialogResult = DialogResult.Ignore;
            btnPortable.SetBounds(138, 340, 150, 34);
            btnPortable.FlatStyle = FlatStyle.System;
            form.Controls.Add(btnPortable);

            Button btnCancel = new Button();
            btnCancel.Text = "取消";
            btnCancel.DialogResult = DialogResult.Cancel;
            btnCancel.SetBounds(438, 340, 114, 34);
            btnCancel.FlatStyle = FlatStyle.System;
            form.Controls.Add(btnCancel);
            form.CancelButton = btnCancel;

            DialogResult dr = form.ShowDialog();
            if (dr == DialogResult.OK)
            {
                result.Mode = "install";
                result.Directory = rbD.Checked ? dDir : cDir;
                result.Shortcut = chkShortcut.Checked;
            }
            else if (dr == DialogResult.Ignore)
            {
                result.Mode = "portable";
            }
        }
        if (dProbeCreated && !(result.Mode == "install" && String.Equals(result.Directory, dDir, StringComparison.OrdinalIgnoreCase)))
        {
            try { if (Directory.Exists(dDir) && Directory.GetFileSystemEntries(dDir).Length == 0) Directory.Delete(dDir, false); } catch { }
        }
        return result;
    }

    static void Main(string[] args)
    {
        try
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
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
        string exePath = Assembly.GetExecutingAssembly().Location;
        string exeDir = ExeDir();
        bool installedHere = IsInstalledHere(exeDir);
        if (!installedHere)
        {
            string forced = Env("OJ_EXE_INSTALL_DIR");
            if (!String.IsNullOrWhiteSpace(forced))
            {
                bool shortcut = !Env("OJ_EXE_SHORTCUT").Trim().Equals("0") && !Env("OJ_EXE_SHORTCUT").Trim().ToLowerInvariant().Equals("false");
                InstallAndRelaunch(exeDir, forced, shortcut);
                return;
            }
            bool nonInteractive = EnvTrue("OJ_EXE_NO_BROWSER") || EnvTrue("OJ_EXE_NO_INSTALL") || EnvTrue("OJ_EXE_UPDATE_RESTART") || !String.IsNullOrWhiteSpace(Env("OJ_EXE_DATA_DIR"));
            if (!nonInteractive)
            {
                InstallMeta meta = ReadInstallMeta();
                if (!String.IsNullOrWhiteSpace(meta.Dir) && File.Exists(Path.Combine(meta.Dir, InstalledExeName)))
                {
                    if (CompareVersions(meta.Version, AppVersion) >= 0)
                    {
                        Log("already installed v" + meta.Version + " at " + meta.Dir + "; opening installed copy");
                        Show("工作台已安装在本机：\n" + meta.Dir + "\n\n即将打开已安装的版本。", 0x40);
                        LaunchInstalled(Path.Combine(meta.Dir, InstalledExeName), meta.Dir);
                        return;
                    }
                }
                else
                {
                    Log("first run installer shown; version=" + AppVersion);
                }
                InstallOptions opts = ShowInstaller();
                if (opts.Mode == "cancel") { Log("install cancelled"); return; }
                if (opts.Mode == "install") { InstallAndRelaunch(exeDir, opts.Directory, opts.Shortcut); return; }
                Log("portable mode chosen");
            }
        }
        RunRoot(RootDir());
    }

    static void RunRoot(string root)
    {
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
        try { info.EnvironmentVariables["OJ_EXE_LAUNCHER"] = Assembly.GetExecutingAssembly().Location; } catch { }
        try { info.EnvironmentVariables["OJ_EXE_LAUNCHER_PID"] = Process.GetCurrentProcess().Id.ToString(); } catch { }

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
