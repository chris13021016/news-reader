' NewsReader.vbs — 双击运行，窗口最小化到任务栏
' 启动 NewsReader 启动器

Dim WshShell, FSo, PythonExe, LauncherPy, WorkDir

Set WshShell = CreateObject("WScript.Shell")
Set FSo = CreateObject("Scripting.FileSystemObject")

' 获取当前脚本所在目录（即 news-reader 目录）
WorkDir = FSo.GetParentFolderName(WScript.ScriptFullName)

' 检查 venv 是否存在
PythonExe = WorkDir & "\venv\Scripts\python.exe"
If Not FSo.FileExists(PythonExe) Then
    PythonExe = "python.exe"
End If

' 构建命令
CmdLine = """" & PythonExe & """ """ & WorkDir & "\launcher.py"""

' 运行方式：7 = 最小化窗口（任务栏可见），0 = 隐藏
WshShell.Run CmdLine, 7, False
