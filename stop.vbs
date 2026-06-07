' stop.vbs — 停止 NewsReader 服务
' 双击运行，杀掉所有 python 进程（NewsReader 相关）

Dim WshShell, ObjResult

Set WshShell = CreateObject("WScript.Shell")

' 杀掉 python.exe 进程（会同时停止 Flask 服务）
ObjResult = WshShell.Run("taskkill /F /IM python.exe /T", 0, True)

If ObjResult = 0 Then
    MsgBox "NewsReader 服务已停止。", vbInformation, "NewsReader"
Else
    MsgBox "未找到运行中的 NewsReader 服务。", vbExclamation, "NewsReader"
End If
