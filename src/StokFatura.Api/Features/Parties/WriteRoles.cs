using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Controllers;
using Microsoft.AspNetCore.Mvc.Filters;
using StokFatura.Api.Features.Users;

namespace StokFatura.Api.Features.Parties;

[AttributeUsage(AttributeTargets.Class)]
public class WriteRolesAttribute(params Role[] roles) : Attribute
{
    public Role[] Roles { get; } = roles;
}

[AttributeUsage(AttributeTargets.Method)]
public class RequireWriteRoleAttribute : Attribute, IAuthorizationFilter
{
    public void OnAuthorization(AuthorizationFilterContext context)
    {
        var controller = (context.ActionDescriptor as ControllerActionDescriptor)?.ControllerTypeInfo;
        var roles = controller?.GetCustomAttribute<WriteRolesAttribute>()?.Roles ?? [];
        if (!roles.Any(r => context.HttpContext.User.IsInRole(r.ToString())))
        {
            context.Result = new ForbidResult();
        }
    }
}
