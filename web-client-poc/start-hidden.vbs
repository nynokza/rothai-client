Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
root = fso.GetParentFolderName(WScript.ScriptFullName)
php = root & "\..\Ragnarok\Server\bin\php\PHP-8.4.18\php.exe"
If Not fso.FileExists(php) Then php = "D:\GAME\RO\Ragnarok-Portable\Ragnarok\Server\bin\php\PHP-8.4.18\php.exe"
sh.CurrentDirectory = root
sh.Run """" & php & """ -S 0.0.0.0:8095 -t """ & root & """", 0, False

